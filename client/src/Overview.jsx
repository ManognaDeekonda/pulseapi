import { Link } from 'react-router-dom'
import { Activity, ArrowUpRight, Clock3, Gauge, RadioTower, Server, ShieldCheck, Siren, Timer } from 'lucide-react'
import { useRead } from './api'
import { Badge, Empty, health, Metric, ms, Panel, percent, Read, stamp, Title, ViewAll } from './ui'
import { Distribution, Trend } from './Charts'

export default function Overview({ revision, monitors, add }) {
  const stats = useRead('/dashboard/stats',revision)
  const trend = useRead('/dashboard/trends',revision,30000)
  const incidents = useRead('/incidents?limit=5',revision)
  return <>
    <Title title="Overview" subtitle="Availability and performance across your APIs.">{add}</Title>
    <Read query={stats}>{s=><div className="metrics">
      <Metric icon={Server} name="Total monitors" value={s.totalMonitors} hint={s.up + ' operational'}/>
      <Metric icon={Activity} name="Overall uptime" value={percent(s.uptimePercentage)} hint={s.totalChecks + ' checks'} color="green"/>
      <Metric icon={Timer} name="Avg. response" value={ms(s.averageResponseTimeMs)} hint="Complete HTTP responses" color="cyan"/>
      <Metric icon={Siren} name="Active incidents" value={s.activeIncidents} hint={s.resolvedIncidents + ' resolved'} color="red"/>
    </div>}</Read>
    <div className="split">
      <Panel title={<><Gauge/>Response time</>} action={<span className="caption"><Clock3 size={14}/>Last 24 hours</span>}>
        <Read query={trend}>{data=><Trend data={data}/>}</Read>
      </Panel>
      <Panel title={<><RadioTower/>Monitor health</>}><Read query={stats}>{s=><Distribution stats={s}/>}</Read></Panel>
    </div>
    <div className="split">
      <Panel title="Monitor status" action={<ViewAll to="/monitors"/>}>
        <Read query={monitors}>{list=>list.length ? list.slice(0,5).map(m=>
          <Link className="summaryRow" key={m._id} to={'/monitors/'+m._id}>
            <span className="tile"><Server size={17}/></span>
            <span className="truncate grow"><b>{m.name}</b><small className="truncate">{m.url}</small></span>
            <span className="hideSmall muted">{stamp(m.lastCheckedAt)}</span><Badge value={health(m)}/><ArrowUpRight size={15}/>
          </Link>) : <Empty icon={Server}>Add a monitor to start tracking an API.</Empty>}</Read>
      </Panel>
      <Panel title="Recent incidents" action={<ViewAll to="/incidents"/>}>
        <Read query={incidents}>{page=>page.items.length ? page.items.map(i=>
          <Link key={i._id} className="summaryRow" to={'/incidents/'+i._id}>
            <span className="truncate grow"><b>{monitors.data?.find(m=>m._id===i.monitorId)?.name || 'Monitor'}</b>
              <small>{i.incidentType} · {stamp(i.startedAt)}</small></span>
            <Badge value={i.status}/></Link>) : <Empty icon={ShieldCheck}>No incidents recorded.</Empty>}</Read>
      </Panel>
    </div>
  </>
}
