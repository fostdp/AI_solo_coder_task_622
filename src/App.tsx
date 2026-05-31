import { useState, useCallback, useEffect, useRef, useMemo } from 'react'
import { BrowserRouter as Router, Routes, Route, useNavigate, useLocation } from 'react-router-dom'
import ShellLayout from '@/microApps/shell/ShellLayout'
import CavityMonitor from '@/microApps/cavity/CavityMonitor'
import SprueMonitor from '@/microApps/sprue/SprueMonitor'
import CoolingMonitor from '@/microApps/cooling/CoolingMonitor'
import Slider from '@/components/Slider'
import {
  accumulateDamage,
  evaluateLife,
  MATERIALS,
  type ProcessParams,
} from '@/lib/thermalFatigue'

function MonitorApp() {
  const navigate = useNavigate()
  const location = useLocation()

  const [params, setParams] = useState<ProcessParams>({
    pouringTemp: 700,
    coolingTime: 10,
    preheatTemp: 200,
    cycleTime: 30,
    material: 'H13',
  })

  const [running, setRunning] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [cycleNorm, setCycleNorm] = useState(0)
  const [cyclesRun, setCyclesRun] = useState(0)

  const life = useMemo(() => evaluateLife(params), [params])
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

  const getActiveApp = useCallback(() => {
    const path = location.pathname
    if (path.startsWith('/sprue')) return 'sprue'
    if (path.startsWith('/cooling')) return 'cooling'
    return 'cavity'
  }, [location.pathname])

  const handleNavigate = useCallback((appId: string) => {
    navigate(`/${appId}`)
  }, [navigate])

  const activeApp = getActiveApp()

  const renderSubApp = () => {
    switch (activeApp) {
      case 'sprue':
        return <SprueMonitor params={params} cycleNorm={cycleNorm} cyclesRun={cyclesRun} damage={damage} />
      case 'cooling':
        return <CoolingMonitor params={params} cycleNorm={cycleNorm} cyclesRun={cyclesRun} damage={damage} />
      case 'cavity':
      default:
        return (
          <CavityMonitor
            params={params}
            cycleNorm={cycleNorm}
            cyclesRun={cyclesRun}
            damage={damage}
            crackInitiated={crackInitiated}
          />
        )
    }
  }

  return (
    <ShellLayout
      params={params}
      cycleNorm={cycleNorm}
      cyclesRun={cyclesRun}
      damage={damage}
      crackInitiated={crackInitiated}
      activeApp={activeApp}
      onNavigate={handleNavigate}
    >
      <div className="mb-6 rounded-xl bg-slate-900/70 border border-slate-800 p-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setRunning((r) => !r)}
              className={`px-4 py-2 rounded text-sm font-medium ${
                running
                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-900'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {running ? '⏸ 暂停' : '▶ 运行'}
            </button>
            <button
              onClick={() => {
                setCyclesRun(0)
                setCycleNorm(0)
              }}
              className="px-3 py-2 rounded text-sm bg-slate-700 hover:bg-slate-600"
            >
              重置
            </button>
          </div>
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="min-w-[180px]">
              <Slider
                label="速度"
                value={speed}
                min={0.2}
                max={8}
                step={0.1}
                unit="x"
                onChange={(v) => setSpeed(v)}
              />
            </div>
            <div className="min-w-[180px]">
              <Slider
                label="浇注温度"
                value={params.pouringTemp}
                min={550}
                max={900}
                unit="°C"
                onChange={(v) => setParams((p) => ({ ...p, pouringTemp: v }))}
              />
            </div>
            <div className="min-w-[180px]">
              <Slider
                label="冷却时间"
                value={params.coolingTime}
                min={2}
                max={30}
                unit="s"
                onChange={(v) => setParams((p) => ({ ...p, coolingTime: v }))}
              />
            </div>
            <div className="flex items-center gap-2 min-w-[150px]">
              <span className="text-xs text-slate-400 whitespace-nowrap">材料</span>
              <select
                value={params.material}
                onChange={(e) => setParams((p) => ({ ...p, material: e.target.value }))}
                className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-sm"
              >
                {Object.keys(MATERIALS).map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="text-xs text-slate-400 font-mono whitespace-nowrap">
            剩余: {remainingLife.toLocaleString()} 次
          </div>
        </div>
      </div>
      {renderSubApp()}
    </ShellLayout>
  )
}

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/*" element={<MonitorApp />} />
      </Routes>
    </Router>
  )
}
