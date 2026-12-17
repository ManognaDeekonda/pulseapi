import { useEffect, useState } from 'react'
import { Activity } from 'lucide-react'
import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://127.0.0.1:4000/api',
  timeout: 4000
})

export default function App() {
  const [status, setStatus] = useState('Checking connection…')
  function refresh() {
    setStatus('Checking connection…')
    api.get('/health')
      .then(({ data }) => setStatus(data.data.ready ? 'Connected' : 'Database unavailable'))
      .catch(() => setStatus('Service unavailable'))
  }
  useEffect(refresh, [])

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 grid place-items-center p-6">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8">
        <h1 className="flex gap-3 items-center text-2xl font-bold"><Activity className="text-teal-400" />PulseAPI</h1>
        <p className="mt-8 text-sm text-slate-400">API and MongoDB</p>
        <p role="status" className="my-2 text-xl">{status}</p>
        <button className="mt-5 rounded-lg bg-teal-300 px-4 py-2 font-medium text-slate-950 hover:bg-teal-200" onClick={refresh}>Check connection</button>
      </section>
    </main>
  )
}
