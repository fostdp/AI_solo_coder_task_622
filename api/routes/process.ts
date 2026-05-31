import { Router, type Request, type Response } from 'express'
import db from '../db.js'

const router = Router()

router.get('/', (req: Request, res: Response) => {
  const rows = db
    .prepare(
      'SELECT * FROM process_params ORDER BY created_at DESC LIMIT 100',
    )
    .all()
  res.json({ success: true, data: rows })
})

router.get('/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ success: false, error: 'Invalid id' })
    return
  }
  const row = db.prepare('SELECT * FROM process_params WHERE id = ?').get(id)
  if (!row) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }
  res.json({ success: true, data: row })
})

router.post('/', (req: Request, res: Response) => {
  const {
    name = 'unnamed',
    pouring_temp,
    cooling_time,
    mold_preheat = 200,
    cycle_time = 30,
    material = 'H13',
    notes = '',
  } = req.body as Record<string, unknown>
  if (
    typeof pouring_temp !== 'number' ||
    typeof cooling_time !== 'number'
  ) {
    res.status(400).json({ success: false, error: 'Invalid parameters' })
    return
  }
  const stmt = db.prepare(`
    INSERT INTO process_params
      (name, pouring_temp, cooling_time, mold_preheat, cycle_time, material, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  const info = stmt.run(
    name,
    pouring_temp,
    cooling_time,
    mold_preheat,
    cycle_time,
    material,
    notes,
  )
  res.json({ success: true, data: { id: info.lastInsertRowid } })
})

router.put('/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ success: false, error: 'Invalid id' })
    return
  }
  const existing = db
    .prepare('SELECT id FROM process_params WHERE id = ?')
    .get(id)
  if (!existing) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }
  const body = req.body as Record<string, unknown>
  const fields: string[] = []
  const values: unknown[] = []
  for (const key of [
    'name',
    'pouring_temp',
    'cooling_time',
    'mold_preheat',
    'cycle_time',
    'material',
    'notes',
  ]) {
    if (body[key] !== undefined) {
      fields.push(`${key} = ?`)
      values.push(body[key])
    }
  }
  if (fields.length === 0) {
    res.json({ success: true })
    return
  }
  values.push(id)
  db.prepare(`UPDATE process_params SET ${fields.join(', ')} WHERE id = ?`).run(
    ...values,
  )
  res.json({ success: true })
})

router.delete('/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ success: false, error: 'Invalid id' })
    return
  }
  db.prepare('DELETE FROM process_params WHERE id = ?').run(id)
  res.json({ success: true })
})

router.get('/:id/snapshots', (req: Request, res: Response) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ success: false, error: 'Invalid id' })
    return
  }
  const rows = db
    .prepare(
      'SELECT * FROM life_snapshots WHERE process_id = ? ORDER BY created_at DESC LIMIT 200',
    )
    .all(id)
  res.json({ success: true, data: rows })
})

router.post('/:id/snapshots', (req: Request, res: Response) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ success: false, error: 'Invalid id' })
    return
  }
  const existing = db
    .prepare('SELECT id FROM process_params WHERE id = ?')
    .get(id)
  if (!existing) {
    res.status(404).json({ success: false, error: 'Process not found' })
    return
  }
  const {
    cycles_run,
    predicted_life,
    max_stress,
    max_temp,
    min_temp,
    damage,
    fatigue_damage,
    creep_damage,
    crack_x,
    crack_y,
    max_stress_x,
    max_stress_y,
    stress_field_json,
    field_summary_json,
  } = req.body as Record<string, unknown>
  if (
    typeof cycles_run !== 'number' ||
    typeof predicted_life !== 'number' ||
    typeof max_stress !== 'number' ||
    typeof max_temp !== 'number' ||
    typeof min_temp !== 'number' ||
    typeof damage !== 'number'
  ) {
    res.status(400).json({ success: false, error: 'Invalid snapshot fields' })
    return
  }
  const stmt = db.prepare(`
    INSERT INTO life_snapshots
      (process_id, cycles_run, predicted_life, max_stress, max_temp, min_temp, damage,
       fatigue_damage, creep_damage, crack_x, crack_y, max_stress_x, max_stress_y,
       stress_field_json, field_summary_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const info = stmt.run(
    id,
    cycles_run,
    predicted_life,
    max_stress,
    max_temp,
    min_temp,
    damage,
    typeof fatigue_damage === 'number' ? fatigue_damage : 0,
    typeof creep_damage === 'number' ? creep_damage : 0,
    crack_x ?? null,
    crack_y ?? null,
    max_stress_x ?? null,
    max_stress_y ?? null,
    typeof stress_field_json === 'string' ? stress_field_json : null,
    typeof field_summary_json === 'string' ? field_summary_json : null,
  )
  res.json({ success: true, data: { id: info.lastInsertRowid } })
})

export default router
