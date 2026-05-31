import { useEffect, useRef } from 'react'
import type { CyclePoint } from '@/lib/thermalFatigue'

interface Props {
  data: CyclePoint[]
  cursor: number
  width?: number
  height?: number
}

export default function CycleChart({
  data,
  cursor,
  width = 560,
  height = 200,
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

    const padL = 46
    const padR = 16
    const padT = 16
    const padB = 28
    const plotW = W - padL - padR
    const plotH = H - padT - padB

    const temps = data.map((d) => d.temp)
    const stresses = data.map((d) => d.stress)
    const tMin = Math.min(...temps)
    const tMax = Math.max(...temps)
    const sMin = Math.min(...stresses)
    const sMax = Math.max(...stresses)

    ctx.strokeStyle = 'rgba(148,163,184,0.15)'
    ctx.lineWidth = 1
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4
      ctx.beginPath()
      ctx.moveTo(padL, y)
      ctx.lineTo(W - padR, y)
      ctx.stroke()
    }
    for (let i = 0; i <= 5; i++) {
      const x = padL + (plotW * i) / 5
      ctx.beginPath()
      ctx.moveTo(x, padT)
      ctx.lineTo(x, H - padB)
      ctx.stroke()
    }

    ctx.fillStyle = '#cbd5e1'
    ctx.font = '10px sans-serif'
    ctx.textAlign = 'right'
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4
      const t = tMax - ((tMax - tMin) * i) / 4
      ctx.fillText(`${t.toFixed(0)}°C`, padL - 6, y + 3)
    }
    ctx.textAlign = 'left'
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4
      const s = sMax - ((sMax - sMin) * i) / 4
      ctx.fillText(`${s.toFixed(0)}MPa`, W - padR + 4, y + 3)
    }

    ctx.strokeStyle = '#f59e0b'
    ctx.lineWidth = 2
    ctx.beginPath()
    data.forEach((d, i) => {
      const x = padL + plotW * d.norm
      const y = padT + plotH * (1 - (d.temp - tMin) / Math.max(1, tMax - tMin))
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()

    ctx.strokeStyle = '#60a5fa'
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    data.forEach((d, i) => {
      const x = padL + plotW * d.norm
      const y = padT + plotH * (1 - (d.stress - sMin) / Math.max(1, sMax - sMin))
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()
    ctx.setLineDash([])

    const cx = padL + plotW * cursor
    ctx.strokeStyle = '#f43f5e'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(cx, padT)
    ctx.lineTo(cx, H - padB)
    ctx.stroke()

    ctx.fillStyle = '#f59e0b'
    ctx.textAlign = 'left'
    ctx.fillText('温度 Temperature', padL + 4, padT + 10)
    ctx.fillStyle = '#60a5fa'
    ctx.fillText('应力 Stress', padL + 110, padT + 10)

    ctx.fillStyle = '#94a3b8'
    ctx.textAlign = 'center'
    ctx.fillText('循环时间 t / T_cycle', W / 2, H - 8)
  }, [data, cursor])

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="rounded-lg border border-slate-700 shadow-lg"
    />
  )
}
