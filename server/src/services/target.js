import dns from 'node:dns/promises'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'
import { demoEnabled } from '../config/env.js'
import { ApiError } from '../middleware/errors.js'

function isPublic({ address }) {
  const ip = ipaddr.parse(address)
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || ip.match(ipaddr.parse('2000::'), 3))
}

// Call afresh immediately before each native HTTP(S) request. Never reuse saved DNS results.
export async function resolveTarget(value) {
  const invalid = new ApiError(400, 'INVALID_TARGET', 'Use a public HTTP(S) URL without credentials')
  if (!/^https?:\/\/[^/\\?#\s]+/i.test(value) || /[\\\s]/.test(value) || !URL.canParse(value)) throw invalid
  const url = new URL(value)
  if (demoEnabled && value === 'http://127.0.0.1:4100/health') return { url, options: { agent: false } }
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (url.username || url.password || url.port === '0' || /(^|\.)(localhost|local|internal)\.?$/i.test(host)) throw invalid

  const family = isIP(host)
  let answers
  try {
    answers = family ? [{ address: host, family }] : await dns.lookup(host, { all: true })
  } catch {
    throw new ApiError(400, 'DNS_FAILURE', 'Cannot resolve target hostname')
  }
  if (!answers.length || !answers.every(isPublic)) throw invalid

  // Keep the URL host for TLS and Host, but force a new socket to the validated IP.
  const pinned = answers[0]
  return {
    url,
    options: {
      agent: false,
      lookup(name, options, callback) {
        if (name !== host) return callback(invalid)
        if (options.all) return callback(null, [pinned])
        callback(null, pinned.address, pinned.family)
      }
    }
  }
}
