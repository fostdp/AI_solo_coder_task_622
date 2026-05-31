import { useMemo } from 'react'

interface Props {
  maxTemp: number
  minTemp: number
  maxStress: number
  stressAmplitude: number
  predictedLife: number
  damage: number
  fatigueDamagePerCycle: number
  creepDamagePerCycle: number
  cyclesRun: number
  crackInitiated: boolean
}

export default function LifeStats(props: Props) {
  const {
    maxTemp,
    minTemp,
    maxStress,
    stressAmplitude,
    predictedLife,
    damage,
    fatigueDamagePerCycle,
    creepDamagePerCycle,
    cyclesRun,
    crackInitiated,
  } = props

  const items = useMemo(
    () => [
      { label: '最高温度', value: `${maxTemp.toFixed(1)} °C`, color: 'text-amber-300' },
      { label: '最低温度', value: `${minTemp.toFixed(1)} °C`, color: 'text-sky-300' },
      { label: '峰值应力', value: `${maxStress.toFixed(0)} MPa`, color: 'text-indigo-300' },
      { label: '应力幅', value: `${stressAmplitude.toFixed(0)} MPa`, color: 'text-fuchsia-300' },
      { label: '预测寿命', value: `${predictedLife} 次`, color: 'text-emerald-300' },
      { label: '已运行', value: `${cyclesRun} 次`, color: 'text-slate-200' },
    ],
    [maxTemp, minTemp, maxStress, stressAmplitude, predictedLife, cyclesRun],
  )

  const fatigueShare =
    fatigueDamagePerCycle + creepDamagePerCycle > 0
      ? fatigueDamagePerCycle / (fatigueDamagePerCycle + creepDamagePerCycle)
      : 1

  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((it) => (
        <div
          key={it.label}
          className="rounded-md bg-slate-800/60 border border-slate-700 px-3 py-2"
        >
          <div className="text-[11px] text-slate-400">{it.label}</div>
          <div className={`font-mono text-sm ${it.color}`}>{it.value}</div>
        </div>
      ))}
      <div className="col-span-3 rounded-md bg-slate-800/60 border border-slate-700 px-3 py-2">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400">累计损伤 D</div>
            <div className="font-mono text-sm text-rose-300">
              {(damage * 100).toFixed(2)} %
            </div>
          </div>
          <div className="w-40 h-2 bg-slate-900 rounded overflow-hidden flex">
            <div
              className="h-full bg-rose-400"
              style={{ width: `${Math.min(100, damage * 100) * fatigueShare}%` }}
            />
            <div
              className="h-full bg-orange-400"
              style={{ width: `${Math.min(100, damage * 100) * (1 - fatigueShare)}%` }}
            />
          </div>
          <div
            className={`text-xs px-2 py-0.5 rounded ${
              crackInitiated
                ? 'bg-red-500/20 text-red-300 border border-red-500/50'
                : 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
            }`}
          >
            {crackInitiated ? '裂纹已萌生' : '安全'}
          </div>
        </div>
        <div className="mt-1.5 flex justify-between text-[10px] text-slate-400 font-mono">
          <span className="text-rose-300">疲劳 {(fatigueShare * 100).toFixed(0)}%</span>
          <span className="text-orange-300">蠕变 {((1 - fatigueShare) * 100).toFixed(0)}%</span>
          <span>单次损伤 {(1 / Math.max(1, predictedLife) * 100).toFixed(4)}%</span>
        </div>
      </div>
    </div>
  )
}
