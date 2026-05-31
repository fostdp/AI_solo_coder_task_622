import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MoldCanvas from '@/components/MoldCanvas'
import CycleChart from '@/components/CycleChart'
import Slider from '@/components/Slider'
import LifeStats from '@/components/LifeStats'
import {
  accumulateDamage,
  buildCycle,
  buildStressField,
  estimateCrackPosition,
  evaluateLife,
  MATERIALS,
  serializeStressField,
  summarizeField,
  type ProcessParams,
} from '@/lib/thermalFatigue'

interface ProcessRecord {
  id: number
  name: string
  pouring_temp: number
  cooling_time: number
  mold_preheat: number
  cycle_time: number
  material: string
  notes: string
  created_at: string
}

interface SnapshotRecord {
  id: number
  process_id: number
  cycles_run: number
  predicted_life: number
  max_stress: number
  max_temp: number
  min_temp: number
  damage: number
  fatigue_damage: number
  creep_damage: number
  crack_x: number | null
  crack_y: number | null
  max_stress_x: number | null
  max_stress_y: number | null
  stress_field_json: string | null
  field_summary_json: string | null
  created_at: string
}

export default function Home() {
  const [params, setParams] = useState<ProcessParams>({
    pouringTemp: 700,
    coolingTime: 10,
    preheatTemp: 200,
    cycleTime: 30,
    material: 'H13',
  })

  const [running, setRunning] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [cycleNorm, setCycleNorm] = useState(0)
  const [cyclesRun, setCyclesRun] = useState(0)
  const [records, setRecords] = useState<ProcessRecord[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [snapshots, setSnapshots] = useState<SnapshotRecord[]>([])
  const [saveName, setSaveName] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  const life = useMemo(() => evaluateLife(params), [params])
  const cycleData = useMemo(() => buildCycle(params, 80), [params])
  const crackPos = useMemo(() => estimateCrackPosition(params), [params])
  const { damage, remainingLife, crackInitiated } = useMemo(
    () => accumulateDamage(life, cyclesRun),
    [life, cyclesRun],
  )

  const rafRef = useRef<number | null>(null)
  const lastTickRef = useRef<number>(0)

  useEffect(() => {
    if (!running) {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
      return
    }
    lastTickRef.current = performance.now()
    const step = (t: number) => {
      const dt = (t - lastTickRef.current) / 1000
      lastTickRef.current = t
      setCycleNorm((prev) => {
        const dur = Math.max(1, params.cycleTime) / speed
        let next = prev + dt / dur
        let addCycles = 0
        while (next >= 1) {
          next -= 1
          addCycles += 1
        }
        if (addCycles > 0) {
          setCyclesRun((c) => c + addCycles)
        }
        return next
      })
      rafRef.current = requestAnimationFrame(step)
    }
    rafRef.current = requestAnimationFrame(step)
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
    }
  }, [running, params.cycleTime, speed])

  const flash = useCallback((msg: string) => {
    setMessage(msg)
    window.setTimeout(() => setMessage(null), 2200)
  }, [])

  const loadRecords = useCallback(async () => {
    try {
      const res = await fetch('/api/process')
      const j = await res.json()
      if (j.success) setRecords(j.data as ProcessRecord[])
    } catch {
      /* ignore */
    }
  }, [])

  const loadSnapshots = useCallback(async (id: number) => {
    try {
      const res = await fetch(`/api/process/${id}/snapshots`)
      const j = await res.json()
      if (j.success) setSnapshots(j.data as SnapshotRecord[])
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    loadRecords()
  }, [loadRecords])

  const handleSave = async () => {
    try {
      const res = await fetch('/api/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: saveName || `工艺_${Date.now()}`,
          pouring_temp: params.pouringTemp,
          cooling_time: params.coolingTime,
          mold_preheat: params.preheatTemp,
          cycle_time: params.cycleTime,
          material: params.material,
          notes: '',
        }),
      })
      const j = await res.json()
      if (j.success) {
        setSelectedId(j.data.id as number)
        flash('工艺参数已保存')
        loadRecords()
      }
    } catch {
      flash('保存失败')
    }
  }

  const handleLoad = (rec: ProcessRecord) => {
    setParams({
      pouringTemp: rec.pouring_temp,
      coolingTime: rec.cooling_time,
      preheatTemp: rec.mold_preheat,
      cycleTime: rec.cycle_time,
      material: rec.material,
    })
    setSelectedId(rec.id)
    setCyclesRun(0)
    setCycleNorm(0)
    setSaveName(rec.name)
    loadSnapshots(rec.id)
  }

  const handleSnapshot = async () => {
    if (selectedId == null) {
      flash('请先保存或加载一个工艺')
      return
    }
    try {
      const peakNorm = 0.12
      const stressField = buildStressField(peakNorm, params, 24, 16)
      const fieldSummary = summarizeField(stressField)
      const stressFieldJson = serializeStressField(stressField)
      const fieldSummaryJson = JSON.stringify(fieldSummary)
      const res = await fetch(`/api/process/${selectedId}/snapshots`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cycles_run: cyclesRun,
          predicted_life: life.predictedLife,
          max_stress: life.maxStress,
          max_temp: life.maxTemp,
          min_temp: life.minTemp,
          damage,
          fatigue_damage: life.fatigueDamagePerCycle * cyclesRun,
          creep_damage: life.creepDamagePerCycle * cyclesRun,
          crack_x: crackPos.x,
          crack_y: crackPos.y,
          max_stress_x: fieldSummary.maxStressX,
          max_stress_y: fieldSummary.maxStressY,
          stress_field_json: stressFieldJson,
          field_summary_json: fieldSummaryJson,
        }),
      })
      const j = await res.json()
      if (j.success) {
        flash('寿命快照已保存（含应力分布）')
        loadSnapshots(selectedId)
      }
    } catch {
      flash('快照保存失败')
    }
  }

  const handleReset = () => {
    setRunning(false)
    setCyclesRun(0)
    setCycleNorm(0)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-slate-100">
      <header className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-wide">
            压铸模具热疲劳寿命模拟
          </h1>
          <p className="text-xs text-slate-400">
            Die Casting Thermal Fatigue Life Simulator
          </p>
        </div>
        <div className="text-xs text-slate-400 font-mono">
          剩余寿命 ≈ {remainingLife} 次
        </div>
      </header>

      <main className="p-6 grid grid-cols-1 xl:grid-cols-[320px_1fr_300px] gap-6">
        <section className="space-y-4">
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3">
            <h2 className="text-sm font-semibold text-amber-300">工艺参数</h2>
            <Slider
              label="浇注温度"
              value={params.pouringTemp}
              min={550}
              max={900}
              unit="°C"
              onChange={(v) => setParams((p) => ({ ...p, pouringTemp: v }))}
            />
            <Slider
              label="冷却时间"
              value={params.coolingTime}
              min={2}
              max={30}
              unit="s"
              onChange={(v) => setParams((p) => ({ ...p, coolingTime: v }))}
            />
            <Slider
              label="模具预热温度"
              value={params.preheatTemp}
              min={100}
              max={400}
              unit="°C"
              onChange={(v) => setParams((p) => ({ ...p, preheatTemp: v }))}
            />
            <Slider
              label="循环时间"
              value={params.cycleTime}
              min={10}
              max={120}
              unit="s"
              onChange={(v) => setParams((p) => ({ ...p, cycleTime: v }))}
            />
            <label className="block text-sm">
              <div className="text-slate-300 mb-1">模具材料</div>
              <select
                value={params.material}
                onChange={(e) =>
                  setParams((p) => ({ ...p, material: e.target.value }))
                }
                className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-sm"
              >
                {Object.keys(MATERIALS).map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3">
            <h2 className="text-sm font-semibold text-amber-300">模拟控制</h2>
            <div className="flex gap-2">
              <button
                onClick={() => setRunning((r) => !r)}
                className={`flex-1 py-2 rounded text-sm font-medium ${
                  running
                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-900'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {running ? '⏸ 暂停' : '▶ 运行'}
              </button>
              <button
                onClick={handleReset}
                className="px-3 py-2 rounded text-sm bg-slate-700 hover:bg-slate-600"
              >
                重置
              </button>
            </div>
            <Slider
              label="动画速度"
              value={speed}
              min={0.2}
              max={8}
              step={0.1}
              unit="x"
              onChange={(v) => setSpeed(v)}
            />
            <div className="text-xs text-slate-400 font-mono">
              当前循环相位: {(cycleNorm * 100).toFixed(0)}%
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3">
            <h2 className="text-sm font-semibold text-amber-300">保存 / 加载</h2>
            <input
              type="text"
              placeholder="工艺名称"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-sm"
            />
            <div className="flex gap-2">
              <button
                onClick={handleSave}
                className="flex-1 px-3 py-1.5 rounded text-sm bg-indigo-600 hover:bg-indigo-700"
              >
                保存工艺
              </button>
              <button
                onClick={handleSnapshot}
                className="flex-1 px-3 py-1.5 rounded text-sm bg-fuchsia-600 hover:bg-fuchsia-700"
              >
                保存快照
              </button>
            </div>
            <div className="max-h-48 overflow-auto pr-1 space-y-1">
              {records.length === 0 && (
                <div className="text-xs text-slate-500 italic">暂无记录</div>
              )}
              {records.map((r) => (
                <div
                  key={r.id}
                  className={`rounded border px-2 py-1.5 text-xs cursor-pointer ${
                    selectedId === r.id
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-slate-700 hover:border-slate-500'
                  }`}
                  onClick={() => handleLoad(r)}
                >
                  <div className="flex justify-between">
                    <span className="text-slate-200">{r.name}</span>
                    <span className="text-slate-500">#{r.id}</span>
                  </div>
                  <div className="text-slate-400 font-mono">
                    {r.pouring_temp}°C · {r.cooling_time}s · {r.material}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-amber-300">
                模具型腔 / 温度场
              </h2>
              <div className="text-xs text-slate-400">
                温度色阶 · 红色=高温 · 深蓝=预热
              </div>
            </div>
            <MoldCanvas
              params={params}
              cycleNorm={cycleNorm}
              cyclesRun={cyclesRun}
              predictedLife={life.predictedLife}
              crackInitiated={crackInitiated}
              crackPos={crackPos}
              stressAmplitude={life.stressAmplitude}
              width={720}
              height={420}
            />
          </div>

          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
            <h2 className="text-sm font-semibold text-amber-300 mb-2">
              温度 / 应力 循环曲线
            </h2>
            <CycleChart data={cycleData} cursor={cycleNorm} width={720} height={200} />
          </div>
        </section>

        <section className="space-y-4">
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
            <h2 className="text-sm font-semibold text-amber-300 mb-3">
              寿命评估
            </h2>
            <LifeStats
              maxTemp={life.maxTemp}
              minTemp={life.minTemp}
              maxStress={life.maxStress}
              stressAmplitude={life.stressAmplitude}
              predictedLife={life.predictedLife}
              damage={damage}
              fatigueDamagePerCycle={life.fatigueDamagePerCycle}
              creepDamagePerCycle={life.creepDamagePerCycle}
              cyclesRun={cyclesRun}
              crackInitiated={crackInitiated}
            />
          </div>

          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
            <h2 className="text-sm font-semibold text-amber-300 mb-2">
              历史快照
            </h2>
            <div className="max-h-72 overflow-auto text-xs space-y-1">
              {snapshots.length === 0 && (
                <div className="text-slate-500 italic">暂无快照</div>
              )}
              {snapshots.map((s) => (
                <div
                  key={s.id}
                  className="rounded border border-slate-700 px-2 py-1.5 font-mono"
                >
                  <div className="flex justify-between text-slate-400">
                    <span>#{s.id}</span>
                    <span>{s.created_at.slice(11, 19)}</span>
                  </div>
                  <div>
                    循环 {s.cycles_run}/{s.predicted_life} · D ={' '}
                    {(s.damage * 100).toFixed(1)}%
                  </div>
                  <div className="text-slate-500">
                    σ_max {s.max_stress.toFixed(0)}MPa · T{' '}
                    {s.max_temp.toFixed(0)}°C
                  </div>
                  {s.max_stress_x != null && s.max_stress_y != null && (
                    <div className="text-[10px] text-fuchsia-400">
                      σ_max 位置: ({s.max_stress_x.toFixed(2)},{' '}
                      {s.max_stress_y.toFixed(2)})
                    </div>
                  )}
                  {s.crack_x != null && s.crack_y != null && (
                    <div className="text-[10px] text-rose-400">
                      裂纹位置: ({s.crack_x.toFixed(2)}, {s.crack_y.toFixed(2)})
                    </div>
                  )}
                  <div className="text-[10px] text-slate-500">
                    疲劳 {((s.fatigue_damage || 0) * 100).toFixed(1)}% · 蠕变{' '}
                    {((s.creep_damage || 0) * 100).toFixed(1)}%
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 text-xs text-slate-400 space-y-1">
            <div className="text-slate-300 font-semibold mb-1">模型说明</div>
            <div>• 温度：指数衰减近似型腔表层</div>
            <div>• 应力：σ = E·α·ΔT/(1-ν)</div>
            <div>• 寿命：Coffin-Manson ε_a·N_f^c = C</div>
            <div>• 裂纹：应力最大处（型腔拐角）</div>
          </div>
        </section>
      </main>

      {message && (
        <div className="fixed top-4 right-4 bg-emerald-600 text-white px-4 py-2 rounded shadow-lg text-sm">
          {message}
        </div>
      )}
    </div>
  )
}
