import { Router, type Request, type Response } from 'express'
import {
  insertStressHistory,
  getStressHistory,
  getStressHistoryStats,
  triggerRotation,
  rotateHotToCold,
  archiveColdToFile,
  type StressHistoryRecord,
} from '../services/dataRotation.js'

const router = Router()

router.post('/:processId', (req: Request, res: Response) => {
  const processId = Number(req.params.processId)
  if (!Number.isFinite(processId)) {
    res.status(400).json({ success: false, error: 'Invalid process id' })
    return
  }

  const body = req.body as Record<string, unknown>
  const required = ['cycle_number', 'max_stress', 'min_stress', 'stress_amplitude', 'max_temp', 'min_temp', 'avg_temp']
  
  for (const field of required) {
    if (body[field] === undefined) {
      res.status(400).json({ success: false, error: `Missing required field: ${field}` })
      return
    }
  }

  try {
    const record: StressHistoryRecord = {
      process_id: processId,
      cycle_number: body.cycle_number as number,
      max_stress: body.max_stress as number,
      min_stress: body.min_stress as number,
      stress_amplitude: body.stress_amplitude as number,
      max_temp: body.max_temp as number,
      min_temp: body.min_temp as number,
      avg_temp: body.avg_temp as number,
      strain_amplitude: body.strain_amplitude as number | undefined,
      creep_strain: body.creep_strain as number | undefined,
      fatigue_damage_increment: body.fatigue_damage_increment as number | undefined,
      creep_damage_increment: body.creep_damage_increment as number | undefined,
      sensor_data_json: typeof body.sensor_data === 'object' ? JSON.stringify(body.sensor_data) : undefined,
    }

    const id = insertStressHistory(record)
    res.json({ success: true, data: { id } })
  } catch (e) {
    res.status(500).json({ success: false, error: (e as Error).message })
  }
})

router.get('/:processId', (req: Request, res: Response) => {
  const processId = Number(req.params.processId)
  if (!Number.isFinite(processId)) {
    res.status(400).json({ success: false, error: 'Invalid process id' })
    return
  }

  const startCycle = req.query.start_cycle !== undefined ? Number(req.query.start_cycle) : undefined
  const endCycle = req.query.end_cycle !== undefined ? Number(req.query.end_cycle) : undefined
  const limit = req.query.limit !== undefined ? Number(req.query.limit) : 1000

  try {
    const data = getStressHistory(processId, startCycle, endCycle, limit)
    res.json({ success: true, data })
  } catch (e) {
    res.status(500).json({ success: false, error: (e as Error).message })
  }
})

router.get('/:processId/stats', (req: Request, res: Response) => {
  const processId = Number(req.params.processId)
  if (!Number.isFinite(processId)) {
    res.status(400).json({ success: false, error: 'Invalid process id' })
    return
  }

  try {
    const stats = getStressHistoryStats(processId)
    res.json({ success: true, data: stats })
  } catch (e) {
    res.status(500).json({ success: false, error: (e as Error).message })
  }
})

router.post('/:processId/rotate', (req: Request, res: Response) => {
  const processId = Number(req.params.processId)
  if (!Number.isFinite(processId)) {
    res.status(400).json({ success: false, error: 'Invalid process id' })
    return
  }

  try {
    const moved = rotateHotToCold(processId)
    const archived = archiveColdToFile(processId)
    res.json({
      success: true,
      data: {
        movedToCold: moved,
        archivedToFile: archived.archived,
        archiveFile: archived.file,
      },
    })
  } catch (e) {
    res.status(500).json({ success: false, error: (e as Error).message })
  }
})

router.post('/rotate-all', (_req: Request, res: Response) => {
  try {
    const result = triggerRotation()
    res.json({ success: true, data: result })
  } catch (e) {
    res.status(500).json({ success: false, error: (e as Error).message })
  }
})

export default router
