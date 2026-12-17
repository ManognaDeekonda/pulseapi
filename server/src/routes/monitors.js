import { Router } from 'express'
import { manual, history, monitorStats } from '../controllers/reports.js'
import * as controller from '../controllers/monitors.js'
import { validateConfig, validateId } from '../middleware/monitors.js'

export const monitors = Router()
monitors.param('id', validateId)
monitors.post('/:id/check', manual)
monitors.get('/:id/history', history)
monitors.get('/:id/stats', monitorStats)
monitors.get('/', controller.list)
monitors.post('/', validateConfig, controller.create)
monitors.get('/:id', controller.get)
monitors.patch('/:id', validateConfig, controller.update)
monitors.patch('/:id/pause', controller.setEnabled(false))
monitors.patch('/:id/resume', controller.setEnabled(true))
monitors.delete('/:id', controller.remove)
