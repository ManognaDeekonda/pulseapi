import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Activity, ArrowLeft, Clock, Pause, Pencil, Play, Search, Timer, Trash2, X } from 'lucide-react'
import { useRead } from './api'
import { Badge, Empty, Facts, health, Metric, ms, Pager, Panel, percent, Read, stamp, Title } from './ui'
import { Trend } from './Charts'
import { Related } from './Incidents'

const fields = [
  ['intervalSeconds','Check interval (s)',10,86400,60],
  ['expectedStatus','Expected HTTP status',100,599,200],
  ['timeoutMs','Timeout (ms)',100,30000,5000],
  ['latencyThresholdMs','Latency threshold (ms)',1,30000,1000]
]

export function MonitorDialog({ dialog, show, busy, mutate }) {
  const ref = useRef(null)
  const [error,setError] = useState('')
  const { monitor: m, remove } = dialog
  const label = remove ? 'Delete monitor' : m ? 'Save changes' : 'Create monitor'
  useEffect(()=>{
    const el = ref.current
    el.showModal()
    return ()=>el.close()
  },[])
  function submit(event) {
    event.preventDefault()
    setError('')
    const path = '/monitors' + (m ? '/' + m._id : '')
    if (remove) return mutate(path+'?confirm=true','delete',null,'Monitor deleted',setError)
    const body = Object.fromEntries(new FormData(event.currentTarget))
    body.enabled = body.enabled === 'on'
    body.name = body.name.trim()
    body.url = body.url.trim()
    if (!body.name) return setError('Enter a monitor name.')
    for (const [key] of fields) body[key] = Number(body[key])
    if (m) {
      for (const key of Object.keys(body)) if (body[key] === (m[key] ?? '')) delete body[key]
      if (!Object.keys(body).length) return show(null)
    }
    mutate(path,m ? 'patch' : 'post',body,m ? 'Monitor updated' : 'Monitor created',setError)
  }
  return <dialog ref={ref} aria-labelledby="modalTitle" onCancel={event=>busy ? event.preventDefault() : show(null)}>
    <form onSubmit={submit}>
      <div className="panelTop"><h2 id="modalTitle">{remove ? 'Delete monitor?' : m ? 'Edit monitor' : 'Add monitor'}</h2>
        <button className="icon" type="button" aria-label="Close" disabled={!!busy} onClick={()=>show(null)}><X/></button></div>
      {remove ? <p className="p-6">Permanently delete <b>{m.name}</b> and all its checks, incidents and diagnoses? This cannot be undone.</p> :
        <div className="formGrid">
          <label className="col-span-2">Monitor name<input name="name" required maxLength={100} defaultValue={m?.name} placeholder="Payments API"/></label>
          <label className="col-span-2">Endpoint URL (GET)<input name="url" type="url" required maxLength={2048} defaultValue={m?.url} placeholder="https://api.example.com/health"/></label>
          {fields.map(([key,title,min,max,value])=><label key={key}>{title}
            <input type="number" name={key} min={min} max={max} required defaultValue={m?.[key] ?? value}/></label>)}
          <label className="col-span-2">Description (optional)<textarea rows={2} name="description" maxLength={500} defaultValue={m?.description}/></label>
          <label className="col-span-2 flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={m?.enabled ?? true}/>Monitoring enabled</label>
        </div>}
      {error && <div className="error" role="alert">{error}</div>}
      <footer><button type="button" disabled={!!busy} onClick={()=>show(null)}>Cancel</button>
        <button disabled={!!busy} className={remove ? 'danger' : 'primary'}>{busy ? 'Working…' : label}</button></footer>
    </form>
  </dialog>
}

function Actions({ m, busy, mutate, show, compact }) {
  const path = '/monitors/'+m._id
  const toggle = m.enabled ? 'Pause' : 'Resume'
  const buttons = [
    ['Check now', Activity, ()=>mutate(path+'/check','post',null,r=>'Check finished · '+r.health+' · '+ms(r.responseTimeMs)), !m.enabled],
    [toggle, m.enabled ? Pause : Play, ()=>mutate(path+'/'+toggle.toLowerCase(),'patch',null,'Monitor '+(m.enabled?'paused':'resumed'))],
    ['Edit', Pencil, ()=>show({monitor:m})],
    ['Delete', Trash2, ()=>show({monitor:m,remove:true})]
  ]
  return <div className="flex flex-wrap gap-1">{buttons.map(([name, Icon, click, disabled])=>
    <button key={name} aria-label={name} title={name} disabled={!!busy||disabled} onClick={click}
      className={(compact || name==='Delete' ? 'icon ' : '') + (name==='Delete'?'delete':name==='Check now' && !compact?'primary':'')}>
      <Icon/>{!compact && name!=='Delete' && (busy===path+'/check' && name==='Check now'?'Checking…':name)}</button>)}</div>
}

function MonitorRow(props) {
  const { m } = props
  // The list refreshes after each mutation. Only reload stats for changed rows.
  const stats = useRead('/monitors/'+m._id+'/stats',m.updatedAt,0)
  return <tr>
    <td><Link className="name" to={'/monitors/'+m._id}>{m.name}<small>{m.url}</small></Link></td>
    <td data-label="Status"><Badge value={health(m)}/></td>
    {stats.error ? <td colSpan="2"><button onClick={stats.retry}>Retry stats</button></td> :
      <><td data-label="Uptime">{percent(stats.data?.uptimePercentage)}</td><td data-label="Avg. response">{ms(stats.data?.averageResponseTimeMs)}</td></>}
    <td data-label="Last checked">{stamp(m.lastCheckedAt)}</td>
    <td><Actions {...props} compact/></td>
  </tr>
}

export function Monitors(props) {
  const [search,setSearch] = useState('')
  const [status,setStatus] = useState('')
  const [page,setPage] = useState(1)
  const limit = 6
  return <>
    <Title title="Monitors" subtitle="Manage endpoints and run on-demand checks.">{props.add}</Title>
    <section className="panel">
      <div className="filters">
        <label><Search size={17}/><input aria-label="Search monitors" placeholder="Search name or URL" value={search}
          onChange={e=>{setSearch(e.target.value);setPage(1)}}/></label>
        <select aria-label="Filter monitor status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}>
          <option value="">All statuses</option>{['UP','DOWN','DEGRADED','UNKNOWN','PAUSED'].map(s=><option key={s}>{s}</option>)}
        </select>
      </div>
      <Read query={props.monitors}>{list=>{
        const filtered = list.filter(m=>(!status || health(m)===status) && (m.name+' '+m.url).toLowerCase().includes(search.trim().toLowerCase()))
        const current = Math.min(page,Math.ceil(filtered.length/limit)||1)
        return filtered.length ? <>
          <div className="scroll"><table><thead><tr><th>Monitor</th><th>Status</th><th>Uptime</th><th>Avg. response</th><th>Last checked</th><th>Actions</th></tr></thead>
            <tbody>{filtered.slice((current-1)*limit,current*limit).map(m=><MonitorRow key={m._id} m={m} {...props}/>)}</tbody></table></div>
          <Pager page={current} total={filtered.length} limit={limit} change={setPage}/>
        </> : <Empty>{list.length ? 'No monitors match your filters.' : 'Add your first monitor to start checking an endpoint.'}</Empty>
      }}</Read>
    </section>
  </>
}

export function MonitorDetail(props) {
  const {id} = useParams()
  const path = '/monitors/'+id
  const monitor = useRead(path,props.revision)
  const stats = useRead(path+'/stats',props.revision)
  const history = useRead(path+'/history?limit=30',props.revision)
  return <>
    <Link to="/monitors" className="link"><ArrowLeft size={15}/>Monitors</Link>
    <Read query={monitor}>{m=><>
      <Title title={<>{m.name} <Badge value={health(m)}/></>} subtitle={m.url}><Actions {...props} m={m}/></Title>
      {m.description && <p className="muted">{m.description}</p>}
      <Read query={stats}>{s=><div className="metrics">
        <Metric icon={Activity} name="Uptime" value={percent(s.uptimePercentage)} color="green"/>
        <Metric icon={Timer} name="Avg. response" value={ms(s.averageResponseTimeMs)} color="cyan"/>
        <Metric icon={Clock} name="Check interval" value={m.intervalSeconds+' s'}/>
        <Metric icon={Activity} name="Total checks" value={s.totalChecks}/>
      </div>}</Read>
      <div className="split">
        <Panel title="Response time" action={<span className="caption">Latest 30 checks</span>}>
          <Read query={history}>{h=><Trend data={[...h.items].reverse()}/>}</Read>
        </Panel>
        <Panel title="Configuration"><Facts items={[['Method',m.method],['Expected status',m.expectedStatus],
          ['Timeout',ms(m.timeoutMs)],['Latency threshold',ms(m.latencyThresholdMs)],['Last checked',stamp(m.lastCheckedAt)]]}/></Panel>
      </div>
      <Related key={id} id={id} revision={props.revision}/>
      <Panel title="Recent health checks"><Read query={history}>{h=>h.items.length ?
        <div className="scroll"><table><thead><tr><th>Checked</th><th>Health</th><th>HTTP</th><th>Response</th><th>Evidence</th></tr></thead>
          <tbody>{h.items.map(c=><tr key={c._id}><td data-label="Checked">{stamp(c.checkedAt)}</td><td data-label="Health"><Badge value={c.health}/></td>
            <td data-label="HTTP">{c.httpStatus ?? '—'}</td><td data-label="Response">{ms(c.responseTimeMs)}</td><td data-label="Evidence">{c.errorMessage || '—'}
              {c.responseTimeMs == null && c.elapsedMs != null && <small>Probe elapsed: {ms(c.elapsedMs)}</small>}</td></tr>)}</tbody></table></div> :
        <Empty>No completed checks yet.</Empty>}</Read></Panel>
    </>}</Read>
  </>
}
