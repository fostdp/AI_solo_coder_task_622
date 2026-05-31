#!/usr/bin/env node
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import Database from 'better-sqlite3'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const args = process.argv.slice(2)
if (args.length === 0) {
  console.error('Usage: node sync-materials.mjs <materials-json-file>')
  process.exit(1)
}

const inputFile = path.resolve(args[0])
if (!fs.existsSync(inputFile)) {
  console.error(`File not found: ${inputFile}`)
  process.exit(1)
}

const dbPath = path.resolve(__dirname, '..', 'data', 'die_casting.sqlite')
const db = new Database(dbPath)

try {
  const rawData = fs.readFileSync(inputFile, 'utf-8')
  const materialsData = JSON.parse(rawData)

  if (!Array.isArray(materialsData.materials) && !Array.isArray(materialsData)) {
    console.error('Invalid format: expected { materials: [...] } or array')
    process.exit(1)
  }

  const materials = Array.isArray(materialsData) ? materialsData : materialsData.materials

  console.log(`Found ${materials.length} materials to sync`)

  const stmt = db.prepare(`
    INSERT OR REPLACE INTO material_params
    (code, name, E0, alpha0, nu, K0, n0, Y0, fatigueCoeffC, fatigueExpC, fatigueCoeffS, fatigueExpB,
     creepCoeff, creepExpN, creepActivationQ, interactionXi, source, is_active, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))
  `)

  const tx = db.transaction(() => {
    for (let i = 0; i < materials.length; i++) {
      const mat = materials[i]
      const required = ['code', 'name', 'E0', 'alpha0', 'K0', 'n0', 'Y0', 
                       'fatigueCoeffC', 'fatigueExpC', 'fatigueCoeffS', 'fatigueExpB',
                       'creepCoeff', 'creepExpN', 'creepActivationQ']
      
      const missing = required.filter(f => mat[f] === undefined)
      if (missing.length > 0) {
        console.warn(`  Skipping material ${i + 1}: missing fields ${missing.join(', ')}`)
        continue
      }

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
        mat.source ?? 'Imported via Jenkins',
      )
      console.log(`  Synced: ${mat.code} - ${mat.name}`)
    }
  })

  tx()
  console.log(`\nSuccessfully synced ${materials.length} materials`)

  const count = db.prepare('SELECT COUNT(*) as count FROM material_params').get()
  console.log(`Total materials in database: ${count.count}`)

} catch (error) {
  console.error('Sync failed:', error.message)
  process.exit(1)
} finally {
  db.close()
}
