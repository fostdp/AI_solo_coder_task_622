import { useState, useCallback } from 'react'
import type { ProcessParams } from '@/lib/thermalFatigue'
import type { SubAppEvent, SubAppMountProps } from '../types'

const SUB_APPS = [
  { id: 'cavity', name: '型腔监测', icon: '🔲', path: '/cavity' },
  { id: 'sprue', name: '浇道监测', icon: '🌊', path: '/sprue' },
  { id: 'cooling', name: '冷却系统', icon: '❄️', path: '/cooling' },
]

interface ShellLayoutProps {
  params: ProcessParams
  cycleNorm: number
  cyclesRun: number
  damage: number
  crackInitiated: boolean
  children: React.ReactNode
  activeApp: string
  onNavigate: (appId: string) => void
}

export default function ShellLayout({
  params,
  cycleNorm,
  cyclesRun,
  damage,
  crackInitiated,
  children,
  activeApp,
  onNavigate,
}: ShellLayoutProps) {
  const [events, setEvents] = useState<SubAppEvent[]>([])

  const handleEvent = useCallback((event: SubAppEvent) => {
    setEvents((prev) => [event, ...prev].slice(0, 50))
  }, [])

  return (
    <div className="flex h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-slate-100">
      <aside className="w-64 border-r border-slate-800 bg-slate-900/50 flex flex-col">
        <div className="p-4 border-b border-slate-800">
          <h1 className="text-lg font-semibold tracking-wide text-amber-300">
            模具监测平台
          </h1>
          <p className="text-xs text-slate-400 mt-1">Thermal Fatigue Monitor</p>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {SUB_APPS.map((app) => (
            <button
              key={app.id}
              onClick={() => onNavigate(app.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all ${
                activeApp === app.id
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  : 'hover:bg-slate-800 text-slate-300 border border-transparent'
              }`}
            >
              <span className="text-lg">{app.icon}</span>
              <span>{app.name}</span>
            </button>
          ))}
        </nav>
        <div className="p-3 border-t border-slate-800">
          <div className="text-xs text-slate-400 space-y-1">
            <div className="flex justify-between">
              <span>浇注温度</span>
              <span className="text-amber-300">{params.pouringTemp}°C</span>
            </div>
            <div className="flex justify-between">
              <span>冷却时间</span>
              <span className="text-amber-300">{params.coolingTime}s</span>
            </div>
            <div className="flex justify-between">
              <span>已运行循环</span>
              <span className="text-amber-300">{cyclesRun}</span>
            </div>
            <div className="flex justify-between">
              <span>损伤累积</span>
              <span className={`font-mono ${damage > 0.7 ? 'text-rose-400' : damage > 0.3 ? 'text-amber-400' : 'text-emerald-400'}`}>
                {(damage * 100).toFixed(1)}%
              </span>
            </div>
          </div>
        </div>
      </aside>
      <main className="flex-1 flex flex-col overflow-hidden">
        <header className="h-14 border-b border-slate-800 flex items-center justify-between px-6 bg-slate-900/30">
          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-400">
              {SUB_APPS.find((a) => a.id === activeApp)?.name}
            </span>
            {crackInitiated && (
              <span className="px-2 py-0.5 bg-rose-500/20 text-rose-400 text-xs rounded border border-rose-500/30 animate-pulse">
                ⚠️ 裂纹已萌生
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs text-slate-400">实时监控中</span>
          </div>
        </header>
        <div className="flex-1 overflow-auto p-6">
          {children}
        </div>
      </main>
    </div>
  )
}
