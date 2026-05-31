import { useMemo } from 'react'
import MoldCanvas from '@/components/MoldCanvas'
import CycleChart from '@/components/CycleChart'
import LifeStats from '@/components/LifeStats'
import { buildCycle, estimateCrackPosition, evaluateLife, type ProcessParams } from '@/lib/thermalFatigue'

interface CavityMonitorProps {
  params: ProcessParams
  cycleNorm: number
  cyclesRun: number
  damage: number
  crackInitiated: boolean
}

export default function CavityMonitor({ params, cycleNorm, cyclesRun, damage, crackInitiated }: CavityMonitorProps) {
  const life = useMemo(() => evaluateLife(params), [params])
  const cycleData = useMemo(() => buildCycle(params, 80), [params])
  const crackPos = useMemo(() => estimateCrackPosition(params), [params])

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-amber-300">型腔温度场监测</h2>
            <span className="text-xs text-slate-400">Cavity Temperature Field</span>
          </div>
          <MoldCanvas
            params={params}
            cycleNorm={cycleNorm}
            cyclesRun={cyclesRun}
            predictedLife={life.predictedLife}
            crackInitiated={crackInitiated}
            crackPos={crackPos}
            stressAmplitude={life.stressAmplitude}
            width={680}
            height={380}
          />
        </div>
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
            <h2 className="text-sm font-semibold text-amber-300 mb-3">型腔寿命评估</h2>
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
            <h3 className="text-sm font-semibold text-amber-300 mb-2">关键监测点</h3>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between items-center p-2 bg-slate-800/50 rounded">
                <span className="text-slate-400">型腔拐角 A</span>
                <span className="text-rose-400 font-mono">
                  {Math.round(life.maxStress * (0.95 + Math.sin(cycleNorm * Math.PI * 2) * 0.05))} MPa
                </span>
              </div>
              <div className="flex justify-between items-center p-2 bg-slate-800/50 rounded">
                <span className="text-slate-400">型腔拐角 B</span>
                <span className="text-amber-400 font-mono">
                  {Math.round(life.maxStress * (0.82 + Math.sin(cycleNorm * Math.PI * 2 + 0.5) * 0.05))} MPa
                </span>
              </div>
              <div className="flex justify-between items-center p-2 bg-slate-800/50 rounded">
                <span className="text-slate-400">分型面</span>
                <span className="text-emerald-400 font-mono">
                  {Math.round(life.maxStress * (0.65 + Math.sin(cycleNorm * Math.PI * 2 + 1) * 0.05))} MPa
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
        <h2 className="text-sm font-semibold text-amber-300 mb-3">温度 / 应力 循环曲线</h2>
        <CycleChart data={cycleData} cursor={cycleNorm} width={900} height={200} />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">最大应力</div>
          <div className="text-xl font-mono text-rose-400">{life.maxStress.toFixed(0)} MPa</div>
        </div>
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">应力幅值</div>
          <div className="text-xl font-mono text-amber-400">{life.stressAmplitude.toFixed(0)} MPa</div>
        </div>
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">温度变化范围</div>
          <div className="text-xl font-mono text-sky-400">{(life.maxTemp - life.minTemp).toFixed(0)} °C</div>
        </div>
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="text-xs text-slate-400 mb-1">预测寿命</div>
          <div className="text-xl font-mono text-emerald-400">{life.predictedLife.toLocaleString()} 次</div>
        </div>
      </div>
    </div>
  )
}
