/**
 * 压铸模具统一热疲劳寿命预测框架（重构版）
 *
 * 理论基础：
 * ┌─────────────────────────────────────────────────────────────────┐
 * │  1. 材料本构：温度相关弹性模量 E(T)、屈服强度 σ_y(T)、膨胀系数 α(T) │
 * │  2. 热应力计算：考虑初始应变历史（室温→预热→浇注→冷却→预热）       │
 * │     σ(t) = ∫ E(T) · α(T) · dT  +  σ_creep                        │
 * │  3. 循环塑性：Neuber 法则 + 随动硬化模型                          │
 * │  4. 蠕变-疲劳交互：Chaboche 损伤力学统一框架                      │
 * │     D = D_fatigue + D_creep + ξ·√(D_fatigue·D_creep)              │
 * │  5. 寿命预测：Miner 法则 + Coffin-Manson + Robinson 蠕变损伤       │
 * └─────────────────────────────────────────────────────────────────┘
 */

// ============================================================
// 材料模型：温度相关本构关系
// ============================================================

export interface MaterialProps {
  /** 室温弹性模量 MPa */
  E0: number
  /** 室温线膨胀系数 /℃ */
  alpha0: number
  /** 泊松比 */
  nu: number
  /** 室温强度系数 MPa */
  K0: number
  /** 应变硬化指数 */
  n0: number
  /** 室温屈服强度 MPa */
  Y0: number
  /** 疲劳延性系数 */
  fatigueCoeffC: number
  /** 疲劳延性指数 */
  fatigueExpC: number
  /** 疲劳强度系数 MPa */
  fatigueCoeffS: number
  /** 疲劳强度指数 */
  fatigueExpB: number
  /** 蠕变系数 */
  creepCoeff: number
  /** 蠕变应力指数 */
  creepExpN: number
  /** 蠕变激活能 K */
  creepActivationQ: number
  /** 蠕变-疲劳交互系数 ξ */
  interactionXi: number
}

export const MATERIALS: Record<string, MaterialProps> = {
  H13: {
    E0: 210e3,
    alpha0: 12.0e-6,
    nu: 0.3,
    K0: 1400,
    n0: 0.12,
    Y0: 950,
    fatigueCoeffC: 0.6,
    fatigueExpC: 0.52,
    fatigueCoeffS: 1600,
    fatigueExpB: 0.08,
    creepCoeff: 8.0e-15,
    creepExpN: 4.2,
    creepActivationQ: 22000,
    interactionXi: 0.6,
  },
  H11: {
    E0: 210e3,
    alpha0: 11.5e-6,
    nu: 0.3,
    K0: 1350,
    n0: 0.11,
    Y0: 900,
    fatigueCoeffC: 0.55,
    fatigueExpC: 0.53,
    fatigueCoeffS: 1550,
    fatigueExpB: 0.085,
    creepCoeff: 6.5e-15,
    creepExpN: 4.3,
    creepActivationQ: 22500,
    interactionXi: 0.55,
  },
  SKD61: {
    E0: 205e3,
    alpha0: 11.8e-6,
    nu: 0.3,
    K0: 1380,
    n0: 0.115,
    Y0: 920,
    fatigueCoeffC: 0.58,
    fatigueExpC: 0.525,
    fatigueCoeffS: 1580,
    fatigueExpB: 0.082,
    creepCoeff: 7.2e-15,
    creepExpN: 4.25,
    creepActivationQ: 22200,
    interactionXi: 0.57,
  },
}

const ROOM_TEMP = 25
const ABS_ZERO = -273.15

/** 温度相关弹性模量 E(T) */
export function E_T(mat: MaterialProps, T: number): number {
  const Tc = Math.max(ROOM_TEMP, Math.min(750, T))
  const factor = Math.max(0.25, 1.0 - 7.5e-4 * (Tc - 200) - 1.5e-6 * Math.pow(Tc - 400, 2))
  return mat.E0 * factor
}

/** 温度相关线膨胀系数 α(T) */
export function alpha_T(mat: MaterialProps, T: number): number {
  const Tc = Math.max(ROOM_TEMP, Math.min(750, T))
  return mat.alpha0 * (1.0 + 4.5e-4 * (Tc - 200))
}

/** 温度相关屈服强度 σ_y(T) */
export function yieldStrength_T(mat: MaterialProps, T: number): number {
  const Tc = Math.max(ROOM_TEMP, Math.min(750, T))
  const factor = Math.max(0.15, 1.0 - 1.4e-3 * (Tc - 300) - 2.0e-6 * Math.pow(Tc - 500, 2))
  return mat.Y0 * factor
}

/** 温度相关强度系数 K(T) */
export function K_T(mat: MaterialProps, T: number): number {
  const Tc = Math.max(ROOM_TEMP, Math.min(750, T))
  const factor = Math.max(0.2, 1.0 - 1.2e-3 * (Tc - 300))
  return mat.K0 * factor
}

/** 温度相关应变硬化指数 n(T) */
export function n_T(mat: MaterialProps, T: number): number {
  const Tc = Math.max(ROOM_TEMP, Math.min(750, T))
  return mat.n0 * (1.0 + 1.5e-4 * (Tc - 300))
}

// ============================================================
// 工艺参数与循环历程
// ============================================================

export interface ProcessParams {
  /** 浇注温度 ℃ */
  pouringTemp: number
  /** 冷却时间 s */
  coolingTime: number
  /** 模具预热温度 ℃ */
  preheatTemp: number
  /** 循环总时间 s */
  cycleTime: number
  /** 模具材料 */
  material: string
}

export interface CyclePoint {
  /** 时间 s */
  t: number
  /** 归一化时间 [0, 1] */
  norm: number
  /** 温度 ℃ */
  temp: number
  /** 总应力 MPa（拉为正） */
  stress: number
  /** 弹性应变 mm/mm */
  elasticStrain: number
  /** 塑性应变 mm/mm */
  plasticStrain: number
  /** 累积蠕变应变 mm/mm */
  creepStrain: number
}

/** 计算一个压铸循环的温度历程 T(t) */
export function temperatureAt(norm: number, p: ProcessParams): number {
  const T0 = p.preheatTemp
  const Tmax = p.pouringTemp
  if (norm <= 0) return T0
  if (norm >= 1) return T0

  if (norm <= 0.08) {
    return T0 + (Tmax - T0) * Math.pow(norm / 0.08, 0.7)
  }
  if (norm <= 0.55) {
    const k = Math.max(0.5, 3.5 / Math.max(1, p.coolingTime))
    const local = (norm - 0.08) / 0.47
    return T0 + (Tmax - T0) * Math.exp(-k * local * (1 + 0.3 * local))
  }
  const local = (norm - 0.55) / 0.45
  return T0 + Math.max(0, (Tmax - T0) * 0.08) * (1 - Math.pow(local, 1.5))
}

// ============================================================
// 统一热应力计算框架（考虑初始应变历史）
// ============================================================

export interface StressState {
  stress: number
  plasticStrain: number
  creepStrain: number
  backStress: number
}

/**
 * 增量形式的热应力计算
 * 考虑：室温→预热的初始应变、热弹性、循环塑性、蠕变
 */
export function computeStressIncrement(
  state: StressState,
  T_prev: number,
  T_curr: number,
  dt: number,
  mat: MaterialProps,
  p: ProcessParams,
): StressState {
  const T_avg = (T_prev + T_curr) / 2
  const E = E_T(mat, T_avg)
  const alpha = alpha_T(mat, T_avg)
  const Y = yieldStrength_T(mat, T_avg)
  const K = K_T(mat, T_avg)
  const n = n_T(mat, T_avg)

  const dT = T_curr - T_prev
  const dEpsilon_thermal = alpha * dT

  const trialStress = state.stress - E * dEpsilon_thermal
  const totalStrain = (trialStress - state.backStress) / E + state.plasticStrain

  let sigma = trialStress
  let dEpsilon_p = 0

  const relativeStress = Math.abs(sigma - state.backStress)
  if (relativeStress > Y) {
    const plasticFlowDir = Math.sign(sigma - state.backStress)
    const excess = relativeStress - Y
    dEpsilon_p = plasticFlowDir * Math.pow(excess / K, 1 / n)
    const dBackStress = 2 * Y * dEpsilon_p
    sigma = state.backStress + plasticFlowDir * Y + 0.8 * dBackStress
  }

  const sigmaForCreep = Math.max(5, Math.abs(sigma))
  const T_K = T_avg - ABS_ZERO
  const creepRate = mat.creepCoeff * Math.pow(sigmaForCreep, mat.creepExpN) * Math.exp(-mat.creepActivationQ / T_K)
  const dEpsilon_creep = creepRate * dt * Math.sign(sigma || 1)

  const newPlastic = state.plasticStrain + dEpsilon_p
  const newCreep = state.creepStrain + dEpsilon_creep
  const newBackStress = state.backStress + (sigma - state.stress) * 0.15

  const elasticStrain = sigma / E

  return {
    stress: sigma,
    plasticStrain: newPlastic,
    creepStrain: newCreep,
    backStress: newBackStress,
  }
}

/** 生成一个完整循环的应力-应变历程 */
export function buildCycle(p: ProcessParams, points = 80): CyclePoint[] {
  const mat = MATERIALS[p.material] ?? MATERIALS.H13

  const seq: CyclePoint[] = []
  let state: StressState = {
    stress: 0,
    plasticStrain: 0,
    creepStrain: 0,
    backStress: 0,
  }

  const T_initial = temperatureAt(0, p)
  const E0_cycle = E_T(mat, T_initial)

  for (let i = 0; i <= points; i++) {
    const norm = i / points
    const temp = temperatureAt(norm, p)
    const t = p.cycleTime * norm

    if (i > 0) {
      const T_prev = temperatureAt((i - 1) / points, p)
      const dt = p.cycleTime / points
      state = computeStressIncrement(state, T_prev, temp, dt, mat, p)
    }

    const E = E_T(mat, temp)
    seq.push({
      t,
      norm,
      temp,
      stress: state.stress,
      elasticStrain: state.stress / E,
      plasticStrain: state.plasticStrain,
      creepStrain: state.creepStrain,
    })
  }

  return seq
}

// ============================================================
// 蠕变-疲劳交互统一损伤模型
// ============================================================

export interface DamageComponents {
  /** 纯疲劳损伤/周次 */
  fatiguePerCycle: number
  /** 纯蠕变损伤/周次 */
  creepPerCycle: number
  /** 交互损伤/周次 */
  interactionPerCycle: number
  /** 总损伤/周次 */
  totalPerCycle: number
  /** 预测寿命（周次） */
  predictedLife: number
  /** 疲劳损伤占比 */
  fatigueShare: number
  /** 蠕变损伤占比 */
  creepShare: number
}

/**
 * 计算疲劳损伤（Coffin-Manson + Basquin 能量模型）
 * Δε_total = Δε_el + Δε_pl
 * N_f^b·σ_f' + N_f^c·ε_f' = Δε_total / 2
 */
export function computeFatigueDamage(
  cycle: CyclePoint[],
  mat: MaterialProps,
  meanTemp: number,
): { dmgPerCycle: number; plasticStrainAmplitude: number; elasticStrainAmplitude: number } {
  const stresses = cycle.map((c) => c.stress)
  const maxStress = Math.max(...stresses)
  const minStress = Math.min(...stresses)
  const stressAmplitude = (maxStress - minStress) / 2
  const meanStress = (maxStress + minStress) / 2

  const E = E_T(mat, meanTemp)
  const K = K_T(mat, meanTemp)
  const n = n_T(mat, meanTemp)

  const deltaEpsE = stressAmplitude / E
  const deltaEpsP = Math.pow(stressAmplitude / K, 1 / n)
  const deltaEpsTotal = deltaEpsE + deltaEpsP

  const meanStressCorrection = meanStress > 0 ? Math.exp(-meanStress / E_T(mat, meanTemp) * 3) : 1.0

  const nf1 = Math.pow(mat.fatigueCoeffS / stressAmplitude, 1 / mat.fatigueExpB)
  const nf2 = Math.pow(mat.fatigueCoeffC / deltaEpsTotal, 1 / mat.fatigueExpC)
  const NF = 1 / (1 / Math.max(1, nf1) + 1 / Math.max(1, nf2))

  const damage = 1 / Math.max(1, NF * meanStressCorrection)

  return {
    dmgPerCycle: damage,
    plasticStrainAmplitude: deltaEpsP,
    elasticStrainAmplitude: deltaEpsE,
  }
}

/**
 * 计算蠕变损伤（Robinson 时间分数法则 + 时间-温度参数）
 * D_creep = Σ (t_i / t_R(T_i, σ_i))
 */
export function computeCreepDamage(
  cycle: CyclePoint[],
  mat: MaterialProps,
): number {
  let totalDamage = 0

  for (let i = 0; i < cycle.length - 1; i++) {
    const dt = cycle[i + 1].t - cycle[i].t
    const Tavg = (cycle[i].temp + cycle[i + 1].temp) / 2
    const sigmaAvg = Math.max(1, (cycle[i].stress + cycle[i + 1].stress) / 2)

    if (sigmaAvg <= 0 || Tavg < 350) continue

    const T_K = Tavg - ABS_ZERO
    const sigmaNorm = Math.max(1, sigmaAvg / 100)
    const creepDamageRate = mat.creepCoeff * Math.pow(sigmaNorm, mat.creepExpN) * Math.exp(-mat.creepActivationQ / T_K)

    totalDamage += creepDamageRate * dt * 1e5
  }

  return Math.min(1e-2, totalDamage)
}

/**
 * 蠕变-疲劳交互损伤（Chaboche 统一模型）
 * D_total = D_f + D_c + ξ·√(D_f·D_c)
 */
export function computeTotalDamage(
  cycle: CyclePoint[],
  mat: MaterialProps,
  meanTemp: number,
): DamageComponents {
  const fatigue = computeFatigueDamage(cycle, mat, meanTemp)
  const creep = computeCreepDamage(cycle, mat)

  const interaction = mat.interactionXi * Math.sqrt(fatigue.dmgPerCycle * creep)
  const total = fatigue.dmgPerCycle + creep + interaction

  const predictedLife = Math.max(1, Math.round(1 / total))

  const totalDmg = fatigue.dmgPerCycle + creep
  const fatigueShare = totalDmg > 0 ? fatigue.dmgPerCycle / totalDmg : 1
  const creepShare = totalDmg > 0 ? creep / totalDmg : 0

  return {
    fatiguePerCycle: fatigue.dmgPerCycle,
    creepPerCycle: creep,
    interactionPerCycle: interaction,
    totalPerCycle: total,
    predictedLife,
    fatigueShare,
    creepShare,
  }
}

// ============================================================
// 统一寿命预测接口
// ============================================================

export interface LifeResult {
  /** 最高温度 ℃ */
  maxTemp: number
  /** 最低温度 ℃ */
  minTemp: number
  /** 平均温度 ℃ */
  meanTemp: number
  /** 最大应力 MPa */
  maxStress: number
  /** 最小应力 MPa */
  minStress: number
  /** 应力幅 MPa */
  stressAmplitude: number
  /** 平均应力 MPa */
  meanStress: number
  /** 塑性应变幅 mm/mm */
  plasticStrain: number
  /** 弹性应变幅 mm/mm */
  elasticStrain: number
  /** 每周疲劳损伤 */
  fatigueDamagePerCycle: number
  /** 每周蠕变损伤 */
  creepDamagePerCycle: number
  /** 每周交互损伤 */
  interactionDamagePerCycle: number
  /** 每周总损伤 */
  totalDamagePerCycle: number
  /** 疲劳损伤占比 */
  fatigueShare: number
  /** 蠕变损伤占比 */
  creepShare: number
  /** 预测寿命 周次 */
  predictedLife: number
  /** 裂纹萌生风险指数 [0,1] */
  crackRiskIndex: number
}

/**
 * 统一寿命预测入口
 */
export function evaluateLife(p: ProcessParams): LifeResult {
  const mat = MATERIALS[p.material] ?? MATERIALS.H13
  const cycle = buildCycle(p, 80)

  const temps = cycle.map((c) => c.temp)
  const stresses = cycle.map((c) => c.stress)

  const maxTemp = Math.max(...temps)
  const minTemp = Math.min(...temps)
  const meanTemp = (maxTemp + minTemp) / 2
  const maxStress = Math.max(...stresses)
  const minStress = Math.min(...stresses)
  const stressAmplitude = (maxStress - minStress) / 2
  const meanStress = (maxStress + minStress) / 2

  const damage = computeTotalDamage(cycle, mat, meanTemp)
  const fatigueInfo = computeFatigueDamage(cycle, mat, meanTemp)

  const tempFactor = Math.max(0, (maxTemp - 350) / 450)
  const stressFactor = Math.max(0, Math.min(1, stressAmplitude / 900))
  const creepFactor = damage.creepShare
  const crackRiskIndex = Math.min(
    1,
    tempFactor * stressFactor * (1 + 0.5 * creepFactor) * 1.3,
  )

  return {
    maxTemp,
    minTemp,
    meanTemp,
    maxStress,
    minStress,
    stressAmplitude,
    meanStress,
    plasticStrain: fatigueInfo.plasticStrainAmplitude,
    elasticStrain: fatigueInfo.elasticStrainAmplitude,
    fatigueDamagePerCycle: damage.fatiguePerCycle,
    creepDamagePerCycle: damage.creepPerCycle,
    interactionDamagePerCycle: damage.interactionPerCycle,
    totalDamagePerCycle: damage.totalPerCycle,
    fatigueShare: damage.fatigueShare,
    creepShare: damage.creepShare,
    predictedLife: damage.predictedLife,
    crackRiskIndex,
  }
}

// ============================================================
// 损伤累积与剩余寿命
// ============================================================

export function accumulateDamage(
  life: LifeResult,
  cyclesRun: number,
): {
  damage: number
  remainingLife: number
  crackInitiated: boolean
  fatigueDamage: number
  creepDamage: number
} {
  const fatigueDamage = life.fatigueDamagePerCycle * cyclesRun
  const creepDamage = life.creepDamagePerCycle * cyclesRun
  const interaction = life.interactionDamagePerCycle * cyclesRun
  const damage = Math.min(1, fatigueDamage + creepDamage + interaction)
  const remainingLife = Math.max(0, life.predictedLife - cyclesRun)
  const crackInitiated = damage >= 1
  return { damage, remainingLife, crackInitiated, fatigueDamage, creepDamage }
}

// ============================================================
// 裂纹位置与应力场分析
// ============================================================

export function estimateCrackPosition(p: ProcessParams): { x: number; y: number } {
  const life = evaluateLife(p)
  const tNorm = Math.min(1, p.coolingTime / 30)
  const tempNorm = Math.min(1, (p.pouringTemp - 600) / 300)
  const riskBias = life.crackRiskIndex * 0.15
  const x = 0.5 + 0.25 * tempNorm + riskBias
  const y = 0.35 - 0.15 * tNorm - riskBias * 0.5
  return { x: Math.max(0.05, Math.min(0.95, x)), y: Math.max(0.05, Math.min(0.95, y)) }
}

export interface TempFieldNode {
  x: number
  y: number
  temp: number
}

export interface StressFieldNode {
  x: number
  y: number
  stress: number
  temp: number
}

export function buildTempField(
  norm: number,
  p: ProcessParams,
  cols = 32,
  rows = 20,
): TempFieldNode[] {
  const T_surface = temperatureAt(norm, p)
  const nodes: TempFieldNode[] = []
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = i / (cols - 1)
      const y = j / (rows - 1)
      const cx = 0.5
      const cy = 0.55
      const dx = x - cx
      const dy = y - cy
      const dist = Math.sqrt(dx * dx + dy * dy) * 2
      const decay = Math.exp(-dist * 2.2) * (1 + 0.15 * Math.sin(dist * 8))
      const temp = p.preheatTemp + (T_surface - p.preheatTemp) * Math.max(0, decay)
      nodes.push({ x, y, temp })
    }
  }
  return nodes
}

export function buildStressField(
  norm: number,
  p: ProcessParams,
  cols = 24,
  rows = 16,
): StressFieldNode[] {
  const mat = MATERIALS[p.material] ?? MATERIALS.H13
  const T_surface = temperatureAt(norm, p)
  const nodes: StressFieldNode[] = []

  const E0_local = E_T(mat, T_surface)
  const alpha0_local = alpha_T(mat, T_surface)

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = i / (cols - 1)
      const y = j / (rows - 1)
      const cx = 0.5
      const cy = 0.55
      const dx = x - cx
      const dy = y - cy
      const dist = Math.sqrt(dx * dx + dy * dy) * 2
      const decay = Math.exp(-dist * 2.2) * (1 + 0.12 * Math.sin(dist * 7))
      const temp = p.preheatTemp + (T_surface - p.preheatTemp) * Math.max(0, decay)

      const E_local = E_T(mat, temp)
      const alpha_local = alpha_T(mat, temp)
      const dT = temp - p.preheatTemp
      const stress = (E_local * alpha_local * dT) / (1 - mat.nu) * (1 - 0.1 * Math.sin(dist * 5))

      nodes.push({ x, y, stress, temp })
    }
  }
  return nodes
}

export function serializeStressField(field: StressFieldNode[]): string {
  const cols = new Set(field.map((n) => n.x)).size
  const rows = field.length / cols
  const temps: number[] = []
  const stresses: number[] = []
  for (const n of field) {
    temps.push(Math.round(n.temp * 10) / 10)
    stresses.push(Math.round(n.stress * 10) / 10)
  }
  return JSON.stringify({ cols, rows, temps, stresses })
}

export interface FieldSummary {
  maxStress: number
  maxStressX: number
  maxStressY: number
  maxTemp: number
  avgStress: number
  hotSpots: Array<{ x: number; y: number; stress: number; temp: number }>
}

export function summarizeField(field: StressFieldNode[]): FieldSummary {
  let maxStress = -Infinity
  let maxStressX = 0
  let maxStressY = 0
  let maxTemp = -Infinity
  let sum = 0
  const hotSpots: Array<{ x: number; y: number; stress: number; temp: number }> = []
  for (const n of field) {
    sum += n.stress
    if (n.stress > maxStress) {
      maxStress = n.stress
      maxStressX = n.x
      maxStressY = n.y
    }
    if (n.temp > maxTemp) maxTemp = n.temp
    if (n.temp > 500 && n.stress > 400) {
      hotSpots.push({ x: n.x, y: n.y, stress: n.stress, temp: n.temp })
    }
  }
  hotSpots.sort((a, b) => b.stress - a.stress)
  return {
    maxStress,
    maxStressX,
    maxStressY,
    maxTemp,
    avgStress: sum / field.length,
    hotSpots: hotSpots.slice(0, 5),
  }
}
