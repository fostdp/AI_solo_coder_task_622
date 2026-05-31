import Database from 'better-sqlite3'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const dataDir = path.resolve(__dirname, '..', 'data')
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true })
}

const archiveDir = path.resolve(dataDir, 'archive')
if (!fs.existsSync(archiveDir)) {
  fs.mkdirSync(archiveDir, { recursive: true })
}

const dbPath = path.join(dataDir, 'die_casting.sqlite')
const db = new Database(dbPath)

db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')
db.pragma('temp_store = MEMORY')
db.pragma('cache_size = -20000')

db.exec(`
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

CREATE INDEX IF NOT EXISTS idx_stress_hot_process_cycle ON stress_history_hot(process_id, cycle_number);
CREATE INDEX IF NOT EXISTS idx_stress_hot_timestamp ON stress_history_hot(timestamp);
CREATE INDEX IF NOT EXISTS idx_stress_cold_process_cycle ON stress_history_cold(process_id, cycle_number);
CREATE INDEX IF NOT EXISTS idx_snapshots_process ON life_snapshots(process_id);
CREATE INDEX IF NOT EXISTS idx_material_active ON material_params(is_active);
`)

const columns = db.pragma('table_info(life_snapshots)') as Array<{ name: string }>
const hasStressField = columns.some((c) => c.name === 'stress_field_json')
if (!hasStressField) {
  db.exec(`
    ALTER TABLE life_snapshots ADD COLUMN fatigue_damage REAL NOT NULL DEFAULT 0;
    ALTER TABLE life_snapshots ADD COLUMN creep_damage REAL NOT NULL DEFAULT 0;
    ALTER TABLE life_snapshots ADD COLUMN max_stress_x REAL;
    ALTER TABLE life_snapshots ADD COLUMN max_stress_y REAL;
    ALTER TABLE life_snapshots ADD COLUMN stress_field_json TEXT;
    ALTER TABLE life_snapshots ADD COLUMN field_summary_json TEXT;
  `)
}

const initMaterials = db.prepare('SELECT COUNT(*) as count FROM material_params')
const materialCount = (initMaterials.get() as { count: number }).count
if (materialCount === 0) {
  const insertMat = db.prepare(`
    INSERT INTO material_params 
    (code, name, E0, alpha0, K0, n0, Y0, fatigueCoeffC, fatigueExpC, fatigueCoeffS, fatigueExpB,
     creepCoeff, creepExpN, creepActivationQ, interactionXi, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const materials = [
    ['H13', '热作模具钢 H13', 210e3, 12.0e-6, 1400, 0.12, 950, 0.6, 0.52, 1600, 0.08, 8.0e-15, 4.2, 22000, 0.6, 'AISI/SAE Standard'],
    ['H11', '热作模具钢 H11', 210e3, 11.5e-6, 1350, 0.11, 900, 0.55, 0.53, 1550, 0.085, 6.5e-15, 4.3, 22500, 0.55, 'AISI/SAE Standard'],
    ['SKD61', '日本模具钢 SKD61', 205e3, 11.8e-6, 1380, 0.115, 920, 0.58, 0.525, 1580, 0.082, 7.2e-15, 4.25, 22200, 0.57, 'JIS G4404 Standard'],
  ]
  const tx = db.transaction(() => {
    for (const m of materials) insertMat.run(...m)
  })
  tx()
}

export default db
export { archiveDir }
