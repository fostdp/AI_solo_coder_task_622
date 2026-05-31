import { useMemo, useRef, useEffect } from 'react'
import { evaluateLife, type ProcessParams } from '@/lib/thermalFatigue'

interface CoolingMonitorProps {
  params: ProcessParams
  cycleNorm: number
  cyclesRun: number
  damage: number
}

export default function CoolingMonitor({ params, cycleNorm, cyclesRun, damage }: CoolingMonitorProps) {
  const life = useMemo(() => evaluateLife(params), [params])
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = canvas.width
    const H = canvas.height
    ctx.clearRect(0, 0, W, H)

    const bg = ctx.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#0f172a')
    bg.addColorStop(1, '#1e293b')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, H)

    const moldX = W * 0.1
    const moldY = H * 0.15
    const moldW = W * 0.8
    const moldH = H * 0.7

    const tempGradient = ctx.createLinearGradient(moldX, moldY, moldX, moldY + moldH)
    const surfaceTemp = life.minTemp + (life.maxTemp - life.minTemp) * Math.max(0, Math.sin(cycleNorm * Math.PI * 2))
    const coreTemp = life.minTemp + (life.maxTemp - life.minTemp) * 0.3

    const getCoolantColor = (t: number) => {
      const ratio = (t - 20) / (100 - 20)
      const r = Math.floor(30 + ratio * 100)
      const g = Math.floor(100 + ratio * 50)
      const b = Math.floor(200 - ratio * 50)
      return `rgb(${r}, ${g}, ${b})`
    }

    ctx.fillStyle = '#334155'
    ctx.fillRect(moldX, moldY, moldW, moldH)
    ctx.strokeStyle = '#475569'
    ctx.lineWidth = 2
    ctx.strokeRect(moldX, moldY, moldW, moldH)

    const channels = [
      { x: moldX + moldW * 0.2, y: moldY + 30, w: 8, h: moldH - 60 },
      { x: moldX + moldW * 0.4, y: moldY + 30, w: 8, h: moldH - 60 },
      { x: moldX + moldW * 0.6, y: moldY + 30, w: 8, h: moldH - 60 },
      { x: moldX + moldW * 0.8, y: moldY + 30, w: 8, h: moldH - 60 },
    ]

    channels.forEach((ch, idx) => {
      const flowPhase = (cycleNorm * 2 + idx * 0.25) % 1
      const coolantTemp = 30 + idx * 5 + flowPhase * 20
      
      ctx.fillStyle = getCoolantColor(coolantTemp)
      ctx.fillRect(ch.x, ch.y, ch.w, ch.h)
      ctx.strokeStyle = '#0ea5e9'
      ctx.lineWidth = 1
      ctx.strokeRect(ch.x, ch.y, ch.w, ch.h)

      const bubbleCount = 5
      for (let i = 0; i < bubbleCount; i++) {
        const bubbleY = ch.y + ((flowPhase * ch.h + i * ch.h / bubbleCount) % ch.h)
        const bubbleSize = 2 + Math.random() * 3
        ctx.fillStyle = `rgba(255, 255, 255, ${0.3 + Math.random() * 0.3})`
        ctx.beginPath()
        ctx.arc(ch.x + ch.w / 2, bubbleY, bubbleSize, 0, Math.PI * 2)
        ctx.fill()
      }

      ctx.fillStyle = '#94a3b8'
      ctx.font = '10px monospace'
      ctx.textAlign = 'center'
      ctx.fillText(`CH${idx + 1}`, ch.x + ch.w / 2, ch.y - 8)
      ctx.fillText(`${coolantTemp.toFixed(0)}°C`, ch.x + ch.w / 2, ch.y + ch.h + 18)
    })

    const inletManifoldY = moldY - 5
    const outletManifoldY = moldY + moldH + 5
    ctx.fillStyle = '#0284c7'
    ctx.fillRect(moldX - 15, inletManifoldY, moldW + 30, 10)
    ctx.fillRect(moldX - 15, outletManifoldY, moldW + 30, 10)
    ctx.strokeStyle = '#0369a1'
    ctx.strokeRect(moldX - 15, inletManifoldY, moldW + 30, 10)
    ctx.strokeRect(moldX - 15, outletManifoldY, moldW + 30, 10)

    const tempSensorPoints = [
      { x: moldX + moldW * 0.1, y: moldY + 20, label: '型腔表面', temp: surfaceTemp },
      { x: moldX + moldW * 0.3, y: moldY + 50, label: '近表面', temp: surfaceTemp * 0.85 + coreTemp * 0.15 },
      { x: moldX + moldW * 0.5, y: moldY + moldH / 2, label: '型芯内部', temp: coreTemp },
      { x: moldX + moldW * 0.7, y: moldY + 50, label: '冷却通道壁', temp: surfaceTemp * 0.5 + coreTemp * 0.5 },
      { x: moldX + moldW * 0.9, y: moldY + 20, label: '分型面', temp: surfaceTemp * 0.9 },
    ]

    tempSensorPoints.forEach((pt) => {
      ctx.fillStyle = '#f59e0b'
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#94a3b8'
      ctx.font = '10px monospace'
      ctx.textAlign = 'left'
      ctx.fillText(`${pt.label}: ${pt.temp.toFixed(0)}°C`, pt.x + 10, pt.y + 3)
    })

    ctx.fillStyle = '#64748b'
    ctx.font = '12px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('冷却系统温度分布与流道模拟', W / 2, H - 15)
  }, [cycleNorm, life, params])

  const coolingEfficiency = useMemo(() => {
    const base = 0.75
    const timeEffect = Math.max(0, Math.sin(cycleNorm * Math.PI))
    return base + timeEffect * 0.15
  }, [cycleNorm])

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-amber-300">冷却系统监测</h2>
            <span className="text-xs text-slate-400">Cooling System Monitor</span>
          </div>
          <canvas
            ref={canvasRef}
            width={700}
            height={380}
            className="w-full rounded-lg border border-slate-700"
          />
        </div>
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
            <h3 className="text-sm font-semibold text-amber-300 mb-3">冷却效率分析</h3>
            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">冷却效率</span>
                  <span className="text-sky-400 font-mono">{(coolingEfficiency * 100).toFixed(1)}%</span>
                </div>
                <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-500 transition-all duration-300"
                    style={{ width: `${coolingEfficiency * 100}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">冷却液流量</span>
                  <span className="text-emerald-400 font-mono">
                    {(12 + Math.sin(cycleNorm * Math.PI * 2) * 2).toFixed(1)} L/min
                  </span>
                </div>
                <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${65 + Math.sin(cycleNorm * Math.PI * 2) * 10}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">冷却压力</span>
                  <span className="text-amber-400 font-mono">
                    {(0.45 + Math.sin(cycleNorm * Math.PI * 2) * 0.05).toFixed(2)} MPa
                  </span>
                </div>
                <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-300"
                    style={{ width: `${55 + Math.sin(cycleNorm * Math.PI * 2) * 5}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">冷却均匀性</span>
                  <span className="text-slate-400 font-mono">89.2%</span>
                </div>
                <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                  <div className="h-full bg-slate-400" style={{ width: '89.2%' }} />
                </div>
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
            <h3 className="text-sm font-semibold text-amber-300 mb-2">冷却通道状态</h3>
            <div className="text-xs space-y-2">
              <div className="flex justify-between items-center p-2 bg-slate-800/50 rounded">
                <span className="text-slate-400">CH1 - 入口侧</span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-emerald-400">正常</span>
                </span>
              </div>
              <div className="flex justify-between items-center p-2 bg-slate-800/50 rounded">
                <span className="text-slate-400">CH2 - 型腔侧</span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-emerald-400">正常</span>
                </span>
              </div>
              <div className="flex justify-between items-center p-2 bg-slate-800/50 rounded">
                <span className="text-slate-400">CH3 - 型芯侧</span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-emerald-400">正常</span>
                </span>
              </div>
              <div className="flex justify-between items-center p-2 bg-slate-800/50 rounded">
                <span className="text-slate-400">CH4 - 出口侧</span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  <span className="text-amber-400">流速偏低</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">冷却液入口温度</div>
          <div className="text-xl font-mono text-sky-400">28.5 °C</div>
        </div>
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">冷却液出口温度</div>
          <div className="text-xl font-mono text-rose-400">
            {(35 + Math.sin(cycleNorm * Math.PI) * 8).toFixed(1)} °C
          </div>
        </div>
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">换热系数</div>
          <div className="text-xl font-mono text-emerald-400">
            {(12000 + Math.sin(cycleNorm * Math.PI) * 3000).toFixed(0)} W/m²K
          </div>
        </div>
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">结垢风险</div>
          <div className="text-xl font-mono text-amber-400">低 (12%)</div>
        </div>
      </div>
    </div>
  )
}
