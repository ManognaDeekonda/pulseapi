import { Router } from 'express'
import * as reportsController from '../controllers/reports.js'
import { validateId } from '../middleware/monitors.js'

export const reports = Router()
reports.param('id', validateId)
reports.get('/incidents', reportsController.incidents)
reports.get('/incidents/:id', reportsController.incident)
reports.post('/incidents/:id/analyze', reportsController.analyze)
reports.get('/dashboard/stats', reportsController.dashboard)
reports.get('/dashboard/trends', reportsController.dashboardTrends)
