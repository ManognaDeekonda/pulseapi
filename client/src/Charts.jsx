import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { ChartSpline } from 'lucide-react'
import { Empty, ms, stamp } from './ui'

export function Trend({ data }) {
  if (!data.length) return <Empty icon={ChartSpline}>Response times appear after the first check.</Empty>
  const points = data.map(d => ({ time: +new Date(d.hour ?? d.checkedAt), value: d.hour ? d.averageResponseTimeMs : d.responseTimeMs }))
  const measured = points.filter(p=>p.value != null)
  const span = points.at(-1).time - points[0].time
  const clock = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit', minute: '2-digit', hour12: false,
    ...(span >= 86400000 ? { month: 'short', day: 'numeric' } : {}),
    ...(span < 3600000 && !data[0].hour ? { second: '2-digit' } : {})
  })
  if (!measured.length) return <Empty icon={ChartSpline}>No complete HTTP responses in this period.</Empty>
  return <div className="chart" role="img" aria-label={measured.length + ' response time samples, latest ' + ms(measured.at(-1).value)}>
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <AreaChart data={points} margin={{ top: 12, right: 24, bottom: 4, left: 0 }}>
        <defs><linearGradient id="cyanArea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#26c6ff" stopOpacity=".24"/><stop offset="100%" stopColor="#26c6ff" stopOpacity="0"/>
        </linearGradient></defs>
        <CartesianGrid vertical={false} stroke="#26354a" strokeDasharray="4 5"/>
        <XAxis dataKey="time" type="number" domain={points.length===1 ? [points[0].time-1,points[0].time+1] : ['dataMin','dataMax']} ticks={points.map(p=>p.time)}
          tickFormatter={clock.format} minTickGap={34} tickMargin={10} axisLine={false} tickLine={false}/>
        <YAxis width={70} tickFormatter={ms} axisLine={false} tickLine={false} tickCount={5}/>
        <Tooltip labelFormatter={stamp} formatter={v=>[ms(v),'Response']} contentStyle={{ background:'#101c2e',border:'1px solid #34475f',borderRadius:9 }}/>
        <Area type="linear" dataKey="value" stroke="#39cafa" strokeWidth={2.5} fill="url(#cyanArea)"
          dot={points.length < 10 || points.length !== measured.length ? { r: 3, fill: '#39cafa' } : false} isAnimationActive={false}/>
      </AreaChart>
    </ResponsiveContainer>
  </div>
}

export function Distribution({ stats }) {
  const slices = [
    ['Operational',stats.up,'#3dd9a2'],['Down',stats.down,'#fa7082'],['Degraded',stats.degraded,'#ffbc54'],
    ['Paused',stats.paused,'#8e9bb3'],['Unknown',stats.unknown,'#526782']
  ].map(([name,value,color])=>({name,value,color}))
  return <div className="distribution">
    <div className="donut">
      {stats.totalMonitors > 0 && <PieChart width={144} height={144}>
        <Pie data={slices.filter(s=>s.value)} dataKey="value" innerRadius={55} outerRadius={69}
          stroke="#101a2b" strokeWidth={2} startAngle={90} endAngle={-270} isAnimationActive={false}>
          {slices.filter(s=>s.value).map(s=><Cell key={s.name} fill={s.color}/>)}
        </Pie></PieChart>}
      <div><strong>{stats.totalMonitors}</strong>Monitors</div>
    </div>
    <div className="legend">{slices.map(s=><div key={s.name}><i style={{background:s.color}}/>{s.name}<b>{s.value}</b></div>)}</div>
  </div>
}
