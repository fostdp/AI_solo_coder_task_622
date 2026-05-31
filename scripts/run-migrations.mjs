#!/usr/bin/env node
import path from 'path'
import { fileURLToPath } from 'url'
import Database from 'better-sqlite3'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const dbPath = path.resolve(__dirname, '..', 'data', 'die_casting.sqlite')
const db = new Database(dbPath)

try {
  console.log('Running database migrations...')

  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  const migrations = [
    {
      version: 1,
      description: 'Initial schema with process_params and life_snapshots',
      sql: `
        CREATE TABLE IF NOT EXISTS process_params (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL DEFAULT 'unnamed',
          pouring_temp REAL NOT NULL,
          cooling_time REAL NOT NULL,
          mold_preheat REAL NOT NULL DEFAULT 200,
          cycle_time REAL NOT NULL DEFAULT 30,
          material TEXT NOT NULL DEFAULT 'H13',
          notes TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS life_snapshots (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          process_id INTEGER NOT NULL,
          cycles_run INTEGER NOT NULL,
          predicted_life INTEGER NOT NULL,
          max_stress REAL NOT NULL,
          max_temp REAL NOT NULL,
          min_temp REAL NOT NULL,
          damage REAL NOT NULL,
          fatigue_damage REAL NOT NULL DEFAULT 0,
          creep_damage REAL NOT NULL DEFAULT 0,
          crack_x REAL,
          crack_y REAL,
          max_stress_x REAL,
          max_stress_y REAL,
          stress_field_json TEXT,
          field_summary_json TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (process_id) REFERENCES process_params(id) ON DELETE CASCADE
        );
      `
    },
    {
      version: 2,
      description: 'Add stress history tables for hot/cold storage',
      sql: `
        CREATE TABLE IF NOT EXISTS stress_history_hot (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          process_id INTEGER NOT NULL,
          cycle_number INTEGER NOT NULL,
          timestamp TEXT NOT NULL DEFAULT (datetime('now')),
          max_stress REAL NOT NULL,
          min_stress REAL NOT NULL,
          stress_amplitude REAL NOT NULL,
          max_temp REAL NOT NULL,
          min_temp REAL NOT NULL,
          avg_temp REAL NOT NULL,
          strain_amplitude REAL NOT NULL DEFAULT 0,
          creep_strain REAL NOT NULL DEFAULT 0,
          fatigue_damage_increment REAL NOT NULL DEFAULT 0,
          creep_damage_increment REAL NOT NULL DEFAULT 0,
          sensor_data_json TEXT,
          FOREIGN KEY (process_id) REFERENCES process_params(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS stress_history_cold (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          process_id INTEGER NOT NULL,
          cycle_number INTEGER NOT NULL,
          timestamp TEXT NOT NULL,
          max_stress REAL NOT NULL,
          min_stress REAL NOT NULL,
          stress_amplitude REAL NOT NULL,
          max_temp REAL NOT NULL,
          min_temp REAL NOT NULL,
          avg_temp REAL NOT NULL,
          strain_amplitude REAL NOT NULL DEFAULT 0,
          creep_strain REAL NOT NULL DEFAULT 0,
          fatigue_damage_increment REAL NOT NULL DEFAULT 0,
          creep_damage_increment REAL NOT NULL DEFAULT 0,
          sensor_data_json TEXT,
          archived_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS archive_metadata (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          process_id INTEGER NOT NULL,
          archive_file TEXT NOT NULL,
          start_cycle INTEGER NOT NULL,
          end_cycle INTEGER NOT NULL,
          record_count INTEGER NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (process_id) REFERENCES process_params(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_stress_hot_process_cycle ON stress_history_hot(process_id, cycle_number);
        CREATE INDEX IF NOT EXISTS idx_stress_hot_timestamp ON stress_history_hot(timestamp);
        CREATE INDEX IF NOT EXISTS idx_stress_cold_process_cycle ON stress_history_cold(process_id, cycle_number);
      `
    },
    {
      version: 3,
      description: 'Add material_params table for centralized material library',
      sql: `
        CREATE TABLE IF NOT EXISTS material_params (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          E0 REAL NOT NULL,
          alpha0 REAL NOT NULL,
          nu REAL NOT NULL DEFAULT 0.3,
          K0 REAL NOT NULL,
          n0 REAL NOT NULL,
          Y0 REAL NOT NULL,
          fatigueCoeffC REAL NOT NULL,
          fatigueExpC REAL NOT NULL,
          fatigueCoeffS REAL NOT NULL,
          fatigueExpB REAL NOT NULL,
          creepCoeff REAL NOT NULL,
          creepExpN REAL NOT NULL,
          creepActivationQ REAL NOT NULL,
          interactionXi REAL NOT NULL DEFAULT 0.5,
          source TEXT,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_material_active ON material_params(is_active);
      `
    }
  ]

  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    description TEXT,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`)

  const appliedVersions = db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version)

  for (const migration of migrations) {
    if (appliedVersions.includes(migration.version)) {
      console.log(`  Skipping migration v${migration.version}: already applied`)
      continue
    }

    console.log(`  Applying migration v${migration.version}: ${migration.description}`)
    db.exec(migration.sql)
    db.prepare('INSERT INTO schema_migrations (version, description) VALUES (?, ?)').run(migration.version, migration.description)
    console.log(`    ✓ Applied successfully`)
  }

  console.log('\nAll migrations completed successfully')

  const currentVersion = db.prepare('SELECT MAX(version) as max_version FROM schema_migrations').get()
  console.log(`Current schema version: ${currentVersion.max_version}`)

} catch (error) {
  console.error('Migration failed:', error.message)
  process.exit(1)
} finally {
  db.close()
}
