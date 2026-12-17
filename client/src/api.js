import axios from 'axios'
import { useEffect, useState } from 'react'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://127.0.0.1:4000/api',
  timeout: 40000
})

export async function request(path, method = 'get', data, signal) {
  const response = await api.request({ url: path, method, data, signal, timeout: method === 'get' ? 10000 : 40000 })
  return response.data.data
}

export function message(error) {
  const detail = error.response?.data?.error
  const errors = {
    INVALID_TARGET: 'Use a public HTTP or HTTPS address without credentials. Private and local addresses are blocked.',
    DNS_FAILURE: 'The server could not resolve this hostname. Check the address and try again.',
    MONITOR_BUSY: 'A check or update is in progress. Try again shortly.',
    AI_UNAVAILABLE: 'Gemini is unavailable. Configure the key on the server and restart it.',
    RATE_LIMIT: 'Request limit reached. Wait a minute before retrying.'
  }
  return errors[detail?.code] || detail?.message || (error.response?.status === 503
    ? 'The database is unavailable.' : 'Cannot reach PulseAPI. Check your connection and the backend server.')
}

// One timer per resource, scheduled after completion. Abort stale reads on navigation or edits.
export function useRead(path, revision = 0, delay = 15000) {
  const [result, setResult] = useState({})
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    let timer
    async function load() {
      let interval = delay
      try {
        const data = await request(path, 'get', undefined, controller.signal)
        if (controller.signal.aborted) return
        setResult({ path, data, time: new Date() })
        if (['PENDING', 'PROCESSING'].includes(data?.aiStatus)) interval = 3500
      } catch (error) {
        if (controller.signal.aborted) return
        setResult(old => ({ ...(old.path === path && error.response?.status !== 404 ? old : {}), path, error: message(error) }))
        if (error.response?.status === 429) interval = 60000
      }
      if (interval) timer = setTimeout(() => document.hidden ? wait() : load(), interval)
    }
    function wait() {
      timer = setTimeout(() => document.hidden ? wait() : load(), 5000)
    }
    load()
    return () => { clearTimeout(timer); controller.abort() }
  }, [path, revision, delay, retry])
  return { ...(result.path === path ? result : {}), retry: () => setRetry(n => n + 1) }
}
