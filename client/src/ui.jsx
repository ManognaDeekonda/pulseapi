import { Link } from 'react-router-dom'
import { AlertCircle, ArrowRight, ChevronLeft, ChevronRight, Inbox, LoaderCircle, RefreshCw } from 'lucide-react'

export const health = m => m.enabled ? m.health : 'PAUSED'
export const ms = n => n == null ? '—' : Math.round(n) + ' ms'
export const percent = n => n == null ? '—' : n.toFixed(2) + '%'
export const stamp = value => value ? new Date(value).toLocaleString(undefined, {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
}) : '—'
export function duration(value) {
  if (value == null) return '—'
  const s = Math.floor(value / 1000)
  if (s < 1) return value + ' ms'
  if (s < 60) return s + 's'
  if (s < 3600) return Math.floor(s / 60) + 'm ' + s % 60 + 's'
  return Math.floor(s / 3600) + 'h ' + Math.floor(s % 3600 / 60) + 'm'
}

export function Badge({ value }) {
  return <span className={'badge ' + value}><i/>{value}</span>
}

export function Title({ title, subtitle, children }) {
  return <header className="pageTitle"><div className="min-w-0"><h1>{title}</h1>
    {subtitle && <p className="subtitle">{subtitle}</p>}</div>
    <div className="flex flex-wrap gap-2">{children}</div></header>
}

export function Panel({ title, children, action, className = '' }) {
  return <section className={'panel ' + className}><div className="panelTop"><h2>{title}</h2>{action}</div>{children}</section>
}

export function ViewAll({ to }) {
  return <Link className="link" to={to}>View all <ArrowRight size={14}/></Link>
}

export function Empty({ children, icon: Icon = Inbox }) {
  return <div className="empty"><Icon size={24}/>{children}</div>
}

export function Read({ query, children }) {
  if (query.data == null && !query.error) return <div className="empty" role="status"><LoaderCircle className="animate-spin"/>Loading…</div>
  return <>{query.error && <div className="error" role="alert"><AlertCircle size={17}/>{query.error}
    <button onClick={query.retry}><RefreshCw/>Retry</button></div>}
    {query.data != null && children(query.data)}</>
}

export function Pager({ total, limit, page, change }) {
  const pages = Math.max(1, Math.ceil(total / limit))
  if (pages <= 1 && page === 1) return null
  return <div className="pager"><button aria-label="Previous page" disabled={page <= 1} onClick={() => change(page-1)}><ChevronLeft/></button>
    {page} / {pages}<button aria-label="Next page" disabled={page >= pages} onClick={() => change(page+1)}><ChevronRight/></button></div>
}

export function Facts({ items }) {
  return <dl className="facts">{items.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value ?? '—'}</dd></div>)}</dl>
}

export function Metric({ icon: Icon, name, value, hint, color = 'blue' }) {
  return <div className={'panel metric ' + color}><div><span>{name}</span><Icon size={19}/></div>
    <strong>{value}</strong>{hint && <small>{hint}</small>}</div>
}
