import { useEffect, useRef } from 'react'
import { buildTempField, type ProcessParams } from '@/lib/thermalFatigue'

interface Props {
  params: ProcessParams
  cycleNorm: number
  cyclesRun: number
  predictedLife: number
  crackInitiated: boolean
  crackPos: { x: number; y: number }
  stressAmplitude: number
  width?: number
  height?: number
}

function tempColor(t: number, tMin: number, tMax: number): string {
  const n = Math.max(0, Math.min(1, (t - tMin) / Math.max(1, tMax - tMin)))
  const r = Math.round(30 + 225 * n)
  const g = Math.round(30 + 90 * (1 - Math.abs(n - 0.5) * 2))
  const b = Math.round(60 + 40 * (1 - n))
  return `rgb(${r}, ${g}, ${b})`
}

export default function MoldCanvas({
  params,
  cycleNorm,
  cyclesRun,
  predictedLife,
  crackInitiated,
  crackPos,
  stressAmplitude,
  width = 560,
  height = 420,
}: Props) {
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
    bg.addColorStop(1, '#111827')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, H)

    const mold = {
      x: 60,
      y: 40,
      w: W - 120,
      h: H - 80,
      r: 18,
    }

    const field = buildTempField(cycleNorm, params, 36, 24)

    const cellW = mold.w / 36
    const cellH = mold.h / 24
    const tMin = params.preheatTemp
    const tMax = params.pouringTemp

    ctx.save()
    ctx.beginPath()
    roundRect(ctx, mold.x, mold.y, mold.w, mold.h, mold.r)
    ctx.clip()
    for (const node of field) {
      const x = mold.x + node.x * mold.w - cellW / 2
      const y = mold.y + node.y * mold.h - cellH / 2
      ctx.fillStyle = tempColor(node.temp, tMin, tMax)
      ctx.fillRect(x, y, cellW + 1, cellH + 1)
    }
    ctx.restore()

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)'
    ctx.lineWidth = 2
    ctx.beginPath()
    roundRect(ctx, mold.x, mold.y, mold.w, mold.h, mold.r)
    ctx.stroke()

    const cavity = {
      x: mold.x + mold.w * 0.15,
      y: mold.y + mold.h * 0.2,
      w: mold.w * 0.7,
      h: mold.h * 0.6,
    }
    ctx.save()
    const grad = ctx.createLinearGradient(cavity.x, cavity.y, cavity.x, cavity.y + cavity.h)
    const heat = Math.max(0, Math.min(1, (cycleNorm - 0.1) / 0.5))
    const coreTemp = params.preheatTemp + (params.pouringTemp - params.preheatTemp) * (1 - heat)
    grad.addColorStop(0, tempColor(coreTemp, tMin, tMax))
    grad.addColorStop(1, tempColor(coreTemp * 0.85, tMin, tMax))
    ctx.fillStyle = grad
    roundRect(ctx, cavity.x, cavity.y, cavity.w, cavity.h, 14)
    ctx.fill()

    ctx.strokeStyle = '#f59e0b'
    ctx.lineWidth = 2
    ctx.setLineDash([6, 4])
    ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()

    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.font = '12px sans-serif'
    ctx.fillText('模具 Die', mold.x + 10, mold.y + 18)
    ctx.fillStyle = 'rgba(245, 158, 11, 0.95)'
    ctx.fillText('铸件 Casting', cavity.x + 10, cavity.y + 18)

    const px = mold.x + crackPos.x * mold.w
    const py = mold.y + crackPos.y * mold.h

    if (crackInitiated) {
      ctx.save()
      ctx.strokeStyle = '#ef4444'
      ctx.lineWidth = 2
      const len = 22
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI * 2 * i) / 6 + cyclesRun * 0.05
        ctx.beginPath()
        ctx.moveTo(px, py)
        ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.arc(px, py, 5, 0, Math.PI * 2)
      ctx.fillStyle = '#ef4444'
      ctx.fill()
      ctx.fillStyle = '#fecaca'
      ctx.font = 'bold 12px sans-serif'
      ctx.fillText('裂纹 CRACK', px + 10, py - 10)
      ctx.restore()
    } else {
      ctx.save()
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.5)'
      ctx.setLineDash([3, 3])
      ctx.beginPath()
      ctx.arc(px, py, 10 + 3 * Math.sin(cyclesRun * 0.4), 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.restore()
    }

    ctx.fillStyle = '#e2e8f0'
    ctx.font = '12px sans-serif'
    ctx.fillText(`循环 ${cyclesRun}/${predictedLife}`, mold.x + mold.w - 120, mold.y + 18)

    ctx.fillStyle = '#f87171'
    const barW = mold.w - 20
    const ratio = Math.min(1, cyclesRun / Math.max(1, predictedLife))
    ctx.fillRect(mold.x + 10, mold.y + mold.h - 14, barW * ratio, 6)
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'
    ctx.strokeRect(mold.x + 10, mold.y + mold.h - 14, barW, 6)

    ctx.fillStyle = '#94a3b8'
    ctx.font = '11px sans-serif'
    ctx.fillText(`应力幅 Δσ ≈ ${stressAmplitude.toFixed(0)} MPa`, mold.x + 10, H - 8)
  }, [params, cycleNorm, cyclesRun, predictedLife, crackInitiated, crackPos, stressAmplitude])

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="rounded-lg border border-slate-700 shadow-lg"
    />
  )
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}
