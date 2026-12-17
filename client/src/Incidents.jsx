import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, Clock3, Sparkles } from 'lucide-react'
import { useRead } from './api'
import { Badge, duration, Empty, Facts, ms, Pager, Panel, Read, stamp, Title } from './ui'

export function Related({ id, revision }) {
  const [page,setPage] = useState(1)
  const query = useRead('/incidents?limit=100&page='+page,revision,30000)
  return <Panel title="Related incidents">
    <Read query={query}>{data=>{
      const related = data.items.filter(i=>i.monitorId===id)
      return <>
        {related.length ? related.map(i=><Link key={i._id} className="summaryRow" to={'/incidents/'+i._id}>
          <Badge value={i.status}/><span className="grow">{i.incidentType} · {stamp(i.startedAt)}</span>
          <span>{duration(i.durationMs)}</span><ArrowUpRight size={15}/></Link>) :
          <p className="muted p-5">{data.total>100?'No matches in this page of incidents.':'No incidents for this monitor.'}</p>}
        {data.total>100 && <p className="muted px-5">Filtered from groups of 100 workspace incidents. Browse older groups below.</p>}
        <Pager {...data} change={setPage}/>
      </>
    }}</Read>
  </Panel>
}

export function Incidents({ monitors, revision }) {
  const [status,setStatus] = useState('')
  const [page,setPage] = useState(1)
  const query = useRead('/incidents?limit=12&page='+page+(status?'&status='+status:''),revision)
  return <>
    <Title title="Incidents" subtitle="Investigate failures, slow responses and recoveries."/>
    <section className="panel">
      <div className="filters"><div className="tabs">
        {['','OPEN','RESOLVED'].map(v=><button key={v} aria-pressed={status===v} onClick={()=>{setStatus(v);setPage(1)}}>
          {v ? v[0]+v.slice(1).toLowerCase() : 'All incidents'}</button>)}
      </div></div>
      <Read query={query}>{data=><>
        {data.items.length ? <div className="scroll"><table>
          <thead><tr><th>Monitor</th><th>Status</th><th>Severity</th><th>Events</th><th>First observed</th><th>Last observed</th><th>Duration</th></tr></thead>
          <tbody>{data.items.map(i=><tr key={i._id}>
            <td><Link className="name" to={'/incidents/'+i._id}>{monitors.data?.find(m=>m._id===i.monitorId)?.name || 'View incident'}
              <small>{i.incidentType} · {i.errorCategory || 'Check failure'}</small></Link></td>
            <td data-label="Status"><Badge value={i.status}/></td><td data-label="Severity"><Badge value={i.severity}/></td><td data-label="Occurrences">{i.occurrences}</td>
            <td data-label="First observed">{stamp(i.startedAt)}</td><td data-label="Last observed">{stamp(i.lastObservedAt)}</td><td data-label="Duration">{duration(i.durationMs)}</td>
          </tr>)}</tbody>
        </table></div> : <Empty>No {status.toLowerCase()} incidents found.</Empty>}
        <Pager {...data} change={setPage}/>
      </>}</Read>
    </section>
  </>
}

function Diagnosis({ i, mutate, busy }) {
  const a = i.analysis
  const pending = ['PENDING','PROCESSING'].includes(i.aiStatus)
  const failed = i.aiStatus === 'FAILED'
  return <Panel className="diagnosis" title={<><Sparkles/>Gemini diagnosis</>} action={<Badge value={i.aiStatus}/>}>
    <div className="diagnosisBody">
      <p className="muted">{i.aiModel || 'Gemini'} · {stamp(i.aiFinishedAt || i.aiStartedAt || i.aiRequestedAt)}</p>
      {pending ? <p role="status">{i.aiStatus==='PENDING'?'Diagnosis queued.':'Analyzing monitoring evidence…'} This page updates automatically.</p> :
        i.aiStatus==='COMPLETED' && a ? <>
          <p>{a.summary}</p>
          <div className="observations"><h3>Observed facts · monitoring data</h3>
            <ul>{a.observedFacts?.map((text,n)=><li key={n}>{text}</li>)}</ul></div>
          <p className="advisory">AI-generated guidance is advisory. Possible causes are hypotheses and require independent verification.</p>
          <div className="advice">{[['Possible causes',a.possibleCauses],['Troubleshooting steps',a.troubleshooting],
            ['Prevention',a.prevention]].map(([title,items])=><div key={title}><h3>{title}</h3>
              <ul>{items?.map((text,n)=><li key={n}>{text}</li>)}</ul></div>)}</div>
          <div><h3>Diagnosis limitations</h3><p>{a.limitations}</p></div>
        </> : <>
          <p>{failed ? 'Diagnosis failed. Check provider availability and configuration.' : 'No diagnosis available. Analysis requires Gemini on the backend.'}
            {i.aiError && ' ('+i.aiError+')'} Monitoring continues independently.</p>
          <button disabled={!!busy} onClick={()=>mutate('/incidents/'+i._id+'/analyze','post',null,'Diagnosis queued')}>
            <Sparkles/>{busy?'Requesting…':failed?'Retry analysis':'Request analysis'}</button>
        </>}
    </div>
  </Panel>
}

export function IncidentDetail(props) {
  const {id} = useParams()
  const query = useRead('/incidents/'+id,props.revision,12000)
  return <>
    <Link className="link" to="/incidents"><ArrowLeft size={15}/>Incidents</Link>
    <Read query={query}>{i=>{
      const m = props.monitors.data?.find(m=>m._id===i.monitorId)
      return <>
        <Title title={<>{m?.name || 'Incident'} <Badge value={i.status}/></>} subtitle={i.errorMessage || i.incidentType}>
          <Link className="button" to={'/monitors/'+i.monitorId}>View monitor <ArrowUpRight size={16}/></Link>
        </Title>
        <div className="split">
          <Panel title="Monitoring evidence"><Facts items={[
            ['Severity',<Badge value={i.severity}/>],['Condition',i.incidentType],['Occurrences',i.occurrences],
            ['Observed HTTP',i.httpStatus],['Expected HTTP',m?.expectedStatus],['Response time',ms(i.responseTimeMs)],
            ['Error category',i.errorCategory],['Duration',duration(i.durationMs)]
          ]}/></Panel>
          <Panel title={<><Clock3/>Incident timeline</>}>
            <ol className="timeline">{[['First observed',i.startedAt],['Last failure',i.lastObservedAt],
              [i.resolvedAt?'Resolved':'Still open',i.resolvedAt]].map(([label,date])=>
              <li key={label}>{label}{date && <small>{stamp(date)}</small>}</li>)}</ol>
          </Panel>
        </div>
        <Diagnosis i={i} {...props}/>
      </>
    }}</Read>
  </>
}
