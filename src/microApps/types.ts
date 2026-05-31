export interface SubAppMountProps {
  container: HTMLElement
  params: import('@/lib/thermalFatigue').ProcessParams
  cycleNorm: number
  cyclesRun: number
  damage: number
  crackInitiated: boolean
  onEvent?: (event: SubAppEvent) => void
}

export interface SubAppEvent {
  type: 'STRESS_ALERT' | 'TEMPERATURE_ALERT' | 'CRACK_DETECTED'
  data: Record<string, unknown>
  timestamp: number
}

export interface SubAppDefinition {
  id: string
  name: string
  description: string
  icon: string
  mount: (props: SubAppMountProps) => () => void
}
