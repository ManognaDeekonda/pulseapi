import * as monitors from '../services/monitors.js'
import { ApiError } from '../middleware/errors.js'

export async function list(req, res) {
  res.json({ data: await monitors.list() })
}

export async function get(req, res) {
  res.json({ data: await monitors.get(req.params.id) })
}

export async function create(req, res) {
  res.status(201).json({ data: await monitors.create(req.body) })
}

export async function update(req, res) {
  res.json({ data: await monitors.update(req.params.id, req.body) })
}

export const setEnabled = enabled => async (req, res) => {
  res.json({ data: await monitors.update(req.params.id, { enabled }) })
}

export async function remove(req, res) {
  if (req.query.confirm !== 'true') throw new ApiError(400, 'CONFIRM_REQUIRED', 'Delete requires confirm=true')
  res.json({ data: await monitors.remove(req.params.id) })
}
