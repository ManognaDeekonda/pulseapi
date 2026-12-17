import { useEffect, useRef, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Activity, CheckCircle2, CircleAlert, LayoutDashboard, PanelsTopLeft, Plus, RefreshCw, Server, Siren, X } from 'lucide-react'
import { message, request, useRead } from './api'
import { MonitorDialog, Monitors, MonitorDetail } from './Monitors'
import { Incidents, IncidentDetail } from './Incidents'
import Overview from './Overview'

const links = [['/', 'Overview', LayoutDashboard], ['/monitors','Monitors',Server], ['/incidents','Incidents',Siren]]

export default function App() {
  const location = useLocation()
  const navigate = useNavigate()
  const [revision, refresh] = useState(0)
  const [dialog, show] = useState(null)
  const [busy, setBusy] = useState('')
  const [toast, notify] = useState(null)
  const lock = useRef(false)
  const connection = useRead('/health', revision, 20000)
  const monitors = useRead('/monitors', revision)
  const connected = !connection.error && connection.data?.ready
  const section = links.find(([to])=>to === '/' ? location.pathname === '/' : location.pathname.startsWith(to))?.[1]
  useEffect(()=>{
    window.scrollTo(0,0)
    document.title = (section || 'Overview') + ' · PulseAPI'
  },[location.pathname, section])
  useEffect(()=>{
    if (!toast) return
    const timer = setTimeout(()=>notify(null), 4500)
    return ()=>clearTimeout(timer)
  },[toast])

  async function mutate(path, method, data, success, onError) {
    if (lock.current) return
    lock.current = true
    setBusy(path)
    try {
      const result = await request(path,method,data)
      notify({ text: typeof success === 'function' ? success(result) : success })
      show(null)
      if (method === 'delete' && location.pathname.startsWith('/monitors/')) navigate('/monitors')
    } catch (error) {
      if (onError) onError(message(error))
      else notify({ text: message(error), failed: true })
    } finally {
      refresh(n=>n+1)
      lock.current = false
      setBusy('')
    }
  }
  const shared = { revision, monitors, busy, mutate, show,
    add: <button className="primary" disabled={!!busy} onClick={()=>show({})}><Plus/>Add monitor</button> }
  return <div className="shell">
    <aside>
      <div className="brand"><span><Activity size={25} strokeWidth={2.6}/></span>Pulse<span>API</span></div>
      <div className="eyebrow">Workspace</div>
      <nav aria-label="Main">{links.map(([path,name,Icon])=>
        <NavLink to={path} key={path} end={path==='/'}><Icon size={19}/>{name}</NavLink>)}</nav>
      <div className="connection" role="status"><i className={connected ? 'on' : connection.error ? 'off' : ''}/>
        {connected ? 'Backend connected' : connection.error ? 'Backend offline' : 'Connecting…'}</div>
    </aside>
    <main>
      <div className="topbar"><div><PanelsTopLeft size={16}/>Workspace <span>/</span> <b>{section}</b></div>
        <div>{monitors.time && <span>Updated {monitors.time.toLocaleTimeString()}</span>}
          <button className="icon" aria-label="Refresh data" title="Refresh data" onClick={()=>refresh(n=>n+1)}><RefreshCw/></button></div>
      </div>
      <div className="content">
        <Routes>
          <Route path="/" element={<Overview {...shared}/>}/>
          <Route path="/monitors" element={<Monitors {...shared}/>}/>
          <Route path="/monitors/:id" element={<MonitorDetail {...shared}/>}/>
          <Route path="/incidents" element={<Incidents {...shared}/>}/>
          <Route path="/incidents/:id" element={<IncidentDetail {...shared}/>}/>
          <Route path="*" element={<Navigate to="/" replace/>}/>
        </Routes>
      </div>
    </main>
    {dialog && <MonitorDialog {...shared} dialog={dialog}/>}
    {toast && <div role="status" className={'toast ' + (toast.failed ? 'failed' : '')}>
      {toast.failed ? <CircleAlert/> : <CheckCircle2/>}{toast.text}
      <button className="icon" aria-label="Dismiss" onClick={()=>notify(null)}><X/></button></div>}
  </div>
}
