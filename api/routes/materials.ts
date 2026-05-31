import { Router, type Request, type Response } from 'express'
import db from '../db.js'

const router = Router()

router.get('/', (req: Request, res: Response) => {
  const includeInactive = req.query.include_inactive === 'true'
  const rows = includeInactive
    ? db.prepare('SELECT * FROM material_params ORDER BY code').all()
    : db.prepare('SELECT * FROM material_params WHERE is_active = 1 ORDER BY code').all()
  res.json({ success: true, data: rows })
})

router.get('/:code', (req: Request, res: Response) => {
  const code = req.params.code
  const row = db.prepare('SELECT * FROM material_params WHERE code = ?').get(code)
  if (!row) {
    res.status(404).json({ success: false, error: 'Material not found' })
    return
  }
  res.json({ success: true, data: row })
})

router.post('/', (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown>
  const required = ['code', 'name', 'E0', 'alpha0', 'K0', 'n0', 'Y0', 'fatigueCoeffC', 'fatigueExpC', 'fatigueCoeffS', 'fatigueExpB', 'creepCoeff', 'creepExpN', 'creepActivationQ']
  
  for (const field of required) {
    if (body[field] === undefined) {
      res.status(400).json({ success: false, error: `Missing required field: ${field}` })
      return
    }
  }

  const existing = db.prepare('SELECT code FROM material_params WHERE code = ?').get(body.code as string)
  if (existing) {
    res.status(409).json({ success: false, error: 'Material code already exists' })
    return
  }

  try {
    const stmt = db.prepare(`
      INSERT INTO material_params
      (code, name, E0, alpha0, nu, K0, n0, Y0, fatigueCoeffC, fatigueExpC, fatigueCoeffS, fatigueExpB,
       creepCoeff, creepExpN, creepActivationQ, interactionXi, source, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const info = stmt.run(
      body.code,
      body.name,
      body.E0,
      body.alpha0,
      body.nu ?? 0.3,
      body.K0,
      body.n0,
      body.Y0,
      body.fatigueCoeffC,
      body.fatigueExpC,
      body.fatigueCoeffS,
      body.fatigueExpB,
      body.creepCoeff,
      body.creepExpN,
      body.creepActivationQ,
      body.interactionXi ?? 0.5,
      body.source ?? null,
      body.is_active ?? 1,
    )
    res.json({ success: true, data: { id: info.lastInsertRowid, code: body.code } })
  } catch (e) {
    res.status(500).json({ success: false, error: (e as Error).message })
  }
})

router.put('/:code', (req: Request, res: Response) => {
  const code = req.params.code
  const existing = db.prepare('SELECT id FROM material_params WHERE code = ?').get(code)
  if (!existing) {
    res.status(404).json({ success: false, error: 'Material not found' })
    return
  }

  const body = req.body as Record<string, unknown>
  const allowedFields = ['name', 'E0', 'alpha0', 'nu', 'K0', 'n0', 'Y0', 'fatigueCoeffC', 'fatigueExpC', 'fatigueCoeffS', 'fatigueExpB', 'creepCoeff', 'creepExpN', 'creepActivationQ', 'interactionXi', 'source', 'is_active']
  
  const updates: string[] = []
  const values: unknown[] = []

  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      updates.push(`${field} = ?`)
      values.push(body[field])
    }
  }

  if (updates.length === 0) {
    res.json({ success: true, message: 'No changes provided' })
    return
  }

  updates.push('updated_at = datetime(\'now\')')
  values.push(code)

  try {
    db.prepare(`UPDATE material_params SET ${updates.join(', ')} WHERE code = ?`).run(...values)
    res.json({ success: true, message: 'Material updated successfully' })
  } catch (e) {
    res.status(500).json({ success: false, error: (e as Error).message })
  }
})

router.delete('/:code', (req: Request, res: Response) => {
  const code = req.params.code
  const existing = db.prepare('SELECT id FROM material_params WHERE code = ?').get(code)
  if (!existing) {
    res.status(404).json({ success: false, error: 'Material not found' })
    return
  }

  try {
    db.prepare('DELETE FROM material_params WHERE code = ?').run(code)
    res.json({ success: true, message: 'Material deleted successfully' })
  } catch (e) {
    res.status(500).json({ success: false, error: (e as Error).message })
  }
})

router.post('/batch', (req: Request, res: Response) => {
  const materials = req.body.materials as Array<Record<string, unknown>>
  if (!Array.isArray(materials)) {
    res.status(400).json({ success: false, error: 'Materials must be an array' })
    return
  }

  const results: Array<{ code: string; success: boolean; error?: string }> = []

  const tx = db.transaction(() => {
    const stmt = db.prepare(`
      INSERT OR REPLACE INTO material_params
      (code, name, E0, alpha0, nu, K0, n0, Y0, fatigueCoeffC, fatigueExpC, fatigueCoeffS, fatigueExpB,
       creepCoeff, creepExpN, creepActivationQ, interactionXi, source, is_active, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))
    `)

    for (const mat of materials) {
      try {
        stmt.run(
          mat.code,
          mat.name,
          mat.E0,
          mat.alpha0,
          mat.nu ?? 0.3,
          mat.K0,
          mat.n0,
          mat.Y0,
          mat.fatigueCoeffC,
          mat.fatigueExpC,
          mat.fatigueCoeffS,
          mat.fatigueExpB,
          mat.creepCoeff,
          mat.creepExpN,
          mat.creepActivationQ,
          mat.interactionXi ?? 0.5,
          mat.source ?? null,
        )
        results.push({ code: mat.code as string, success: true })
      } catch (e) {
        results.push({ code: (mat.code as string) || 'unknown', success: false, error: (e as Error).message })
      }
    }
  })

  tx()
  res.json({ success: true, data: results, imported: results.filter((r) => r.success).length })
})

export default router
