import db, { archiveDir } from '../db.js'
import path from 'path'
import fs from 'fs'
import zlib from 'zlib'

const HOT_TABLE_RETENTION_CYCLES = 1000
const COLD_TABLE_RETENTION_DAYS = 30
const ARCHIVE_BATCH_SIZE = 500

export interface StressHistoryRecord {
  process_id: number
  cycle_number: number
  max_stress: number
  min_stress: number
  stress_amplitude: number
  max_temp: number
  min_temp: number
  avg_temp: number
  strain_amplitude?: number
  creep_strain?: number
  fatigue_damage_increment?: number
  creep_damage_increment?: number
  sensor_data_json?: string
}

export function insertStressHistory(record: StressHistoryRecord): number {
  const stmt = db.prepare(`
    INSERT INTO stress_history_hot
    (process_id, cycle_number, max_stress, min_stress, stress_amplitude,
     max_temp, min_temp, avg_temp, strain_amplitude, creep_strain,
     fatigue_damage_increment, creep_damage_increment, sensor_data_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const info = stmt.run(
    record.process_id,
    record.cycle_number,
    record.max_stress,
    record.min_stress,
    record.stress_amplitude,
    record.max_temp,
    record.min_temp,
    record.avg_temp,
    record.strain_amplitude ?? 0,
    record.creep_strain ?? 0,
    record.fatigue_damage_increment ?? 0,
    record.creep_damage_increment ?? 0,
    record.sensor_data_json ?? null,
  )
  return info.lastInsertRowid as number
}

export function rotateHotToCold(processId: number): number {
  const thresholdCycle = db
    .prepare('SELECT COALESCE(MAX(cycle_number), 0) as max_cycle FROM stress_history_hot WHERE process_id = ?')
    .get(processId) as { max_cycle: number }
  
  const cutoffCycle = thresholdCycle.max_cycle - HOT_TABLE_RETENTION_CYCLES
  if (cutoffCycle <= 0) return 0

  const tx = db.transaction(() => {
    const toMove = db
      .prepare('SELECT * FROM stress_history_hot WHERE process_id = ? AND cycle_number <= ?')
      .all(processId, cutoffCycle) as Array<Record<string, unknown>>

    if (toMove.length === 0) return 0

    const insertCold = db.prepare(`
      INSERT INTO stress_history_cold
      (process_id, cycle_number, timestamp, max_stress, min_stress, stress_amplitude,
       max_temp, min_temp, avg_temp, strain_amplitude, creep_strain,
       fatigue_damage_increment, creep_damage_increment, sensor_data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const row of toMove) {
      insertCold.run(
        row.process_id,
        row.cycle_number,
        row.timestamp,
        row.max_stress,
        row.min_stress,
        row.stress_amplitude,
        row.max_temp,
        row.min_temp,
        row.avg_temp,
        row.strain_amplitude,
        row.creep_strain,
        row.fatigue_damage_increment,
        row.creep_damage_increment,
        row.sensor_data_json,
      )
    }

    db.prepare('DELETE FROM stress_history_hot WHERE process_id = ? AND cycle_number <= ?').run(
      processId,
      cutoffCycle,
    )

    return toMove.length
  })

  return tx()
}

export function archiveColdToFile(processId: number): { archived: number; file?: string } {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - COLD_TABLE_RETENTION_DAYS)
  const cutoffStr = cutoffDate.toISOString().slice(0, 19).replace('T', ' ')

  const toArchive = db
    .prepare(
      'SELECT * FROM stress_history_cold WHERE process_id = ? AND timestamp < ? ORDER BY cycle_number',
    )
    .all(processId, cutoffStr) as Array<Record<string, unknown>>

  if (toArchive.length === 0) {
    return { archived: 0 }
  }

  const minCycle = toArchive[0].cycle_number as number
  const maxCycle = toArchive[toArchive.length - 1].cycle_number as number

  const archiveFileName = `stress_${processId}_${minCycle}_${maxCycle}_${Date.now()}.json.gz`
  const archivePath = path.join(archiveDir, archiveFileName)

  const jsonData = JSON.stringify(toArchive)
  const compressed = zlib.gzipSync(jsonData, { level: 9 })
  fs.writeFileSync(archivePath, compressed)

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO archive_metadata
      (process_id, archive_file, start_cycle, end_cycle, record_count)
      VALUES (?, ?, ?, ?, ?)
    `).run(processId, archiveFileName, minCycle, maxCycle, toArchive.length)

    db.prepare(
      'DELETE FROM stress_history_cold WHERE process_id = ? AND cycle_number BETWEEN ? AND ?',
    ).run(processId, minCycle, maxCycle)

    return toArchive.length
  })

  const archived = tx()
  return { archived, file: archiveFileName }
}

export function getStressHistory(
  processId: number,
  startCycle?: number,
  endCycle?: number,
  limit: number = 1000,
): Array<Record<string, unknown>> {
  let query = `
    SELECT * FROM (
      SELECT *, 'hot' as source FROM stress_history_hot
      WHERE process_id = ?
      UNION ALL
      SELECT *, 'cold' as source FROM stress_history_cold
      WHERE process_id = ?
    )
    WHERE 1=1
  `
  const params: Array<unknown> = [processId, processId]

  if (startCycle !== undefined) {
    query += ' AND cycle_number >= ?'
    params.push(startCycle)
  }
  if (endCycle !== undefined) {
    query += ' AND cycle_number <= ?'
    params.push(endCycle)
  }

  query += ' ORDER BY cycle_number DESC LIMIT ?'
  params.push(limit)

  return db.prepare(query).all(...params) as Array<Record<string, unknown>>
}

export function getStressHistoryStats(processId: number): {
  hotCount: number
  coldCount: number
  archiveCount: number
  earliestCycle: number
  latestCycle: number
} {
  const hotStats = db
    .prepare(
      'SELECT COUNT(*) as count, COALESCE(MIN(cycle_number), 0) as min_cycle, COALESCE(MAX(cycle_number), 0) as max_cycle FROM stress_history_hot WHERE process_id = ?',
    )
    .get(processId) as { count: number; min_cycle: number; max_cycle: number }

  const coldStats = db
    .prepare(
      'SELECT COUNT(*) as count, COALESCE(MIN(cycle_number), 0) as min_cycle, COALESCE(MAX(cycle_number), 0) as max_cycle FROM stress_history_cold WHERE process_id = ?',
    )
    .get(processId) as { count: number; min_cycle: number; max_cycle: number }

  const archiveStats = db
    .prepare('SELECT COUNT(*) as count, COALESCE(SUM(record_count), 0) as total_records FROM archive_metadata WHERE process_id = ?')
    .get(processId) as { count: number; total_records: number }

  const allCycles = [hotStats.min_cycle, hotStats.max_cycle, coldStats.min_cycle, coldStats.max_cycle].filter((c) => c > 0)
  const earliestCycle = allCycles.length > 0 ? Math.min(...allCycles) : 0
  const latestCycle = allCycles.length > 0 ? Math.max(...allCycles) : 0

  return {
    hotCount: hotStats.count,
    coldCount: coldStats.count,
    archiveCount: archiveStats.total_records,
    earliestCycle,
    latestCycle,
  }
}

export function triggerRotation(): { hotToCold: number; archived: number } {
  const processes = db.prepare('SELECT id FROM process_params').all() as Array<{ id: number }>
  
  let totalHotToCold = 0
  let totalArchived = 0

  for (const p of processes) {
    totalHotToCold += rotateHotToCold(p.id)
    const result = archiveColdToFile(p.id)
    totalArchived += result.archived
  }

  return { hotToCold: totalHotToCold, archived: totalArchived }
}

let rotationTimer: NodeJS.Timeout | null = null

export function startAutoRotation(intervalMs: number = 3600000): void {
  if (rotationTimer) return
  rotationTimer = setInterval(() => {
    try {
      triggerRotation()
    } catch (e) {
      console.error('Auto rotation failed:', e)
    }
  }, intervalMs)
}

export function stopAutoRotation(): void {
  if (rotationTimer) {
    clearInterval(rotationTimer)
    rotationTimer = null
  }
}
