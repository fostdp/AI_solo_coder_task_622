import { useMemo, useRef, useEffect } from 'react'
import { buildCycle, evaluateLife, type ProcessParams } from '@/lib/thermalFatigue'

interface SprueMonitorProps {
  params: ProcessParams
  cycleNorm: number
  cyclesRun: number
  damage: number
}

export default function SprueMonitor({ params, cycleNorm, cyclesRun, damage }: SprueMonitorProps) {
  const life = useMemo(() => evaluateLife(params), [params])
  const cycleData = useMemo(() => buildCycle(params, 80), [params])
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

    const sprueX = W * 0.5
    const sprueTopY = H * 0.15
    const sprueBottomY = H * 0.85
    const sprueTopWidth = W * 0.15
    const sprueBottomWidth = W * 0.08

    const temp = life.minTemp + (life.maxTemp - life.minTemp) * Math.max(0, Math.sin(cycleNorm * Math.PI * 2))

    const getTempColor = (t: number) => {
      const ratio = (t - life.minTemp) / (life.maxTemp - life.minTemp)
      const r = Math.floor(30 + ratio * 225)
      const g = Math.floor(100 - ratio * 80)
      const b = Math.floor(200 - ratio * 180)
      return `rgb(${r}, ${g}, ${b})`
    }

    ctx.fillStyle = getTempColor(temp * 0.95)
    ctx.beginPath()
    ctx.moveTo(sprueX - sprueTopWidth / 2, sprueTopY)
    ctx.lineTo(sprueX + sprueTopWidth / 2, sprueTopY)
    ctx.lineTo(sprueX + sprueBottomWidth / 2, sprueBottomY)
    ctx.lineTo(sprueX - sprueBottomWidth / 2, sprueBottomY)
    ctx.closePath()
    ctx.fill()

    ctx.strokeStyle = '#475569'
    ctx.lineWidth = 2
    ctx.stroke()

    const runnerY = H * 0.75
    const runnerWidth = W * 0.6
    ctx.fillStyle = getTempColor(temp * 0.85)
    ctx.fillRect(sprueX - runnerWidth / 2, runnerY - 8, runnerWidth, 16)
    ctx.strokeStyle = '#475569'
    ctx.lineWidth = 1
    ctx.strokeRect(sprueX - runnerWidth / 2, runnerY - 8, runnerWidth, 16)

    const gatePositions = [-0.35, -0.15, 0.15, 0.35]
    gatePositions.forEach((pos, idx) => {
      const gx = sprueX + pos * runnerWidth
      const gateTemp = temp * (0.75 - idx * 0.05)
      ctx.fillStyle = getTempColor(gateTemp)
      ctx.fillRect(gx - 6, runnerY + 8, 12, 20)
      ctx.strokeRect(gx - 6, runnerY + 8, 12, 20)
    })

    const inletFlow = Math.max(0, Math.sin(cycleNorm * Math.PI * 4))
    if (inletFlow > 0.1) {
      ctx.fillStyle = `rgba(251, 191, 36, ${inletFlow * 0.6})`
      ctx.beginPath()
      ctx.moveTo(sprueX - sprueTopWidth / 2 + 5, sprueTopY)
      ctx.lineTo(sprueX + sprueTopWidth / 2 - 5, sprueTopY)
      ctx.lineTo(sprueX, sprueTopY + 50 + inletFlow * 60)
      ctx.closePath()
      ctx.fill()
    }

    const monitorPoints = [
      { x: sprueX, y: sprueTopY + 30, label: '直浇道入口', factor: 1.0 },
      { x: sprueX, y: (sprueTopY + sprueBottomY) / 2, label: '直浇道中部', factor: 0.92 },
      { x: sprueX, y: sprueBottomY - 10, label: '直浇道出口', factor: 0.85 },
      { x: sprueX - 0.2 * runnerWidth, y: runnerY, label: '横浇道左', factor: 0.78 },
      { x: sprueX + 0.2 * runnerWidth, y: runnerY, label: '横浇道右', factor: 0.75 },
    ]

    monitorPoints.forEach((pt) => {
      const ptTemp = temp * pt.factor
      ctx.fillStyle = '#fbbf24'
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#94a3b8'
      ctx.font = '10px monospace'
      ctx.textAlign = 'left'
      ctx.fillText(`${pt.label}: ${ptTemp.toFixed(0)}°C`, pt.x + 10, pt.y + 3)
    })

    ctx.fillStyle = '#64748b'
    ctx.font = '12px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('浇道系统温度分布模拟', W / 2, H - 15)
  }, [cycleNorm, life, params])

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-amber-300">浇道系统监测</h2>
            <span className="text-xs text-slate-400">Sprue & Runner System</span>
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
            <h3 className="text-sm font-semibold text-amber-300 mb-3">浇道热负荷分析</h3>
            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">直浇道热通量</span>
                  <span className="text-rose-400 font-mono">
                    {(2.5 + Math.sin(cycleNorm * Math.PI * 2) * 1.2).toFixed(2)} MW/m²
                  </span>
                </div>
                <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-rose-500 transition-all duration-300"
                    style={{ width: `${70 + Math.sin(cycleNorm * Math.PI * 2) * 20}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">横浇道热通量</span>
                  <span className="text-amber-400 font-mono">
                    {(1.8 + Math.sin(cycleNorm * Math.PI * 2 + 0.5) * 0.8).toFixed(2)} MW/m²
                  </span>
                </div>
                <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-300"
                    style={{ width: `${55 + Math.sin(cycleNorm * Math.PI * 2 + 0.5) * 15}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">内浇口热通量</span>
                  <span className="text-emerald-400 font-mono">
                    {(1.2 + Math.sin(cycleNorm * Math.PI * 2 + 1) * 0.5).toFixed(2)} MW/m²
                  </span>
                </div>
                <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${40 + Math.sin(cycleNorm * Math.PI * 2 + 1) * 10}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
            <h3 className="text-sm font-semibold text-amber-300 mb-2">浇道寿命预测</h3>
            <div className="text-xs text-slate-400 space-y-2">
              <div className="flex justify-between">
                <span>直浇道寿命</span>
                <span className="text-emerald-400 font-mono">{Math.round(life.predictedLife * 0.85).toLocaleString()} 次</span>
              </div>
              <div className="flex justify-between">
                <span>横浇道寿命</span>
                <span className="text-emerald-400 font-mono">{Math.round(life.predictedLife * 0.92).toLocaleString()} 次</span>
              </div>
              <div className="flex justify-between">
                <span>内浇口寿命</span>
                <span className="text-emerald-400 font-mono">{Math.round(life.predictedLife * 0.78).toLocaleString()} 次</span>
              </div>
              <div className="pt-2 border-t border-slate-700">
                <div className="flex justify-between">
                  <span>系统整体寿命</span>
                  <span className="text-amber-400 font-mono">{Math.round(life.predictedLife * 0.78).toLocaleString()} 次</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">直浇道最高温</div>
          <div className="text-xl font-mono text-rose-400">{(life.maxTemp * 0.95).toFixed(0)} °C</div>
        </div>
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">内浇口流速</div>
          <div className="text-xl font-mono text-sky-400">
            {(35 + Math.sin(cycleNorm * Math.PI * 4) * 15).toFixed(1)} m/s
          </div>
        </div>
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">浇道容积</div>
          <div className="text-xl font-mono text-emerald-400">125 cm³</div>
        </div>
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">已运行循环</div>
          <div className="text-xl font-mono text-amber-400">{cyclesRun.toLocaleString()}</div>
        </div>
      </div>
    </div>
  )
}
