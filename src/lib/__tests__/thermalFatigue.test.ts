import { describe, it, expect } from 'vitest'
import {
  evaluateLife,
  buildCycle,
  computeStressIncrement,
  E_T,
  K_T,
  yieldStrength_T,
  estimateCrackPosition,
  MATERIALS,
  computeTotalDamage,
  computeFatigueDamage,
  computeCreepDamage,
  type ProcessParams,
  type LifeResult,
  type StressState,
} from '../thermalFatigue'

function makeParams(overrides: Partial<ProcessParams> = {}): ProcessParams {
  return {
    pouringTemp: 700,
    coolingTime: 10,
    preheatTemp: 200,
    cycleTime: 30,
    material: 'H13',
    ...overrides,
  }
}

describe('统一热疲劳寿命预测框架（重构版）', () => {
  describe('1. 材料本构模型：温度相关性能', () => {
    it('弹性模量 E(T) 随温度升高而降低', () => {
      const mat = MATERIALS.H13
      const E_200 = E_T(mat, 200)
      const E_500 = E_T(mat, 500)
      const E_700 = E_T(mat, 700)

      console.log(`  E(200℃)=${E_200.toFixed(0)}MPa, E(500℃)=${E_500.toFixed(0)}MPa, E(700℃)=${E_700.toFixed(0)}MPa`)

      expect(E_500).toBeLessThan(E_200)
      expect(E_700).toBeLessThan(E_500)
      expect(E_700).toBeGreaterThan(E_200 * 0.25)
    })

    it('屈服强度 σ_y(T) 随温度升高而降低（高温软化）', () => {
      const mat = MATERIALS.H13
      const Y_300 = yieldStrength_T(mat, 300)
      const Y_500 = yieldStrength_T(mat, 500)
      const Y_700 = yieldStrength_T(mat, 700)

      console.log(`  σ_y(300℃)=${Y_300.toFixed(0)}MPa, σ_y(500℃)=${Y_500.toFixed(0)}MPa, σ_y(700℃)=${Y_700.toFixed(0)}MPa`)

      expect(Y_500).toBeLessThan(Y_300)
      expect(Y_700).toBeLessThan(Y_500)
    })

    it('强度系数 K(T) 随温度升高而降低', () => {
      const mat = MATERIALS.H13
      const K_300 = K_T(mat, 300)
      const K_600 = K_T(mat, 600)

      console.log(`  K(300℃)=${K_300.toFixed(0)}MPa, K(600℃)=${K_600.toFixed(0)}MPa`)

      expect(K_600).toBeLessThan(K_300)
    })
  })

  describe('2. 热应力计算框架：初始应变与增量方法', () => {
    it('computeStressIncrement 实现增量式应力计算', () => {
      const mat = MATERIALS.H13
      const p = makeParams()

      const initial: StressState = {
        stress: 0,
        plasticStrain: 0,
        creepStrain: 0,
        backStress: 0,
      }

      const state1 = computeStressIncrement(initial, 200, 600, 0.1, mat, p)
      expect(state1.stress).not.toBe(0)
      expect(state1.stress).toBeLessThan(0)

      const state2 = computeStressIncrement(state1, 600, 250, 0.1, mat, p)
      expect(state2.plasticStrain).not.toBeLessThan(state1.plasticStrain)

      console.log(`  升温: σ=${state1.stress.toFixed(1)}MPa, ε_p=${(state1.plasticStrain * 1e6).toFixed(2)}με`)
      console.log(`  降温: σ=${state2.stress.toFixed(1)}MPa, ε_p=${(state2.plasticStrain * 1e6).toFixed(2)}με`)
    })

    it('buildCycle 生成完整循环，包含拉压交替应力', () => {
      const p = makeParams()
      const cycle = buildCycle(p, 60)

      expect(cycle.length).toBe(61)
      expect(cycle[0].stress).toBeCloseTo(0, 0)

      const stresses = cycle.map((c) => c.stress)
      const maxStress = Math.max(...stresses)
      const minStress = Math.min(...stresses)
      const finalStress = cycle[cycle.length - 1].stress
      console.log(`  循环: σ_max=${maxStress.toFixed(1)}MPa, σ_min=${minStress.toFixed(1)}MPa, σ_final=${finalStress.toFixed(1)}MPa`)

      expect(maxStress).toBeGreaterThan(0)
      expect(minStress).toBeLessThan(0)
    })
  })

  describe('3. 蠕变-疲劳交互损伤模型', () => {
    it('预热温度升高 → 应力幅降低 → 寿命延长（Bug1 验证）', () => {
      const life150 = evaluateLife(makeParams({ preheatTemp: 150 }))
      const life220 = evaluateLife(makeParams({ preheatTemp: 220 }))
      const life300 = evaluateLife(makeParams({ preheatTemp: 300 }))

      console.log(`  T_preheat=150: Δσ=${life150.stressAmplitude.toFixed(1)}MPa, Nf=${life150.predictedLife}`)
      console.log(`  T_preheat=220: Δσ=${life220.stressAmplitude.toFixed(1)}MPa, Nf=${life220.predictedLife}`)
      console.log(`  T_preheat=300: Δσ=${life300.stressAmplitude.toFixed(1)}MPa, Nf=${life300.predictedLife}`)

      expect(life220.stressAmplitude).toBeLessThan(life150.stressAmplitude)
      expect(life300.stressAmplitude).toBeLessThan(life220.stressAmplitude)
      expect(life220.predictedLife).toBeGreaterThan(life150.predictedLife)
      expect(life300.predictedLife).toBeGreaterThan(life220.predictedLife)
    })

    it('浇注温度升高 → 温度差增大 → 寿命缩短（Bug2 验证）', () => {
      const life650 = evaluateLife(makeParams({ pouringTemp: 650 }))
      const life750 = evaluateLife(makeParams({ pouringTemp: 750 }))
      const life800 = evaluateLife(makeParams({ pouringTemp: 800 }))

      console.log(`  T_pour=650: Δσ=${life650.stressAmplitude.toFixed(1)}MPa, Nf=${life650.predictedLife}, 蠕变占比=${(life650.creepShare * 100).toFixed(2)}%`)
      console.log(`  T_pour=750: Δσ=${life750.stressAmplitude.toFixed(1)}MPa, Nf=${life750.predictedLife}, 蠕变占比=${(life750.creepShare * 100).toFixed(2)}%`)
      console.log(`  T_pour=800: Δσ=${life800.stressAmplitude.toFixed(1)}MPa, Nf=${life800.predictedLife}, 蠕变占比=${(life800.creepShare * 100).toFixed(2)}%`)

      expect(life750.stressAmplitude).toBeGreaterThan(life650.stressAmplitude)
      expect(life800.stressAmplitude).toBeGreaterThan(life750.stressAmplitude)
      expect(life750.predictedLife).toBeLessThan(life650.predictedLife)
      expect(life800.predictedLife).toBeLessThan(life750.predictedLife)
      expect(life800.creepDamagePerCycle).toBeGreaterThan(life750.creepDamagePerCycle)
      expect(life750.creepDamagePerCycle).toBeGreaterThan(life650.creepDamagePerCycle)
    })

    it('蠕变-疲劳交互项非零（Chaboche 模型）', () => {
      const p = makeParams({ pouringTemp: 780, preheatTemp: 180 })
      const mat = MATERIALS.H13
      const cycle = buildCycle(p, 60)
      const damage = computeTotalDamage(cycle, mat, (p.pouringTemp + p.preheatTemp) / 2)

      console.log(`  D_fatigue=${(damage.fatiguePerCycle * 1e6).toFixed(3)}e-6`)
      console.log(`  D_creep=${(damage.creepPerCycle * 1e6).toFixed(3)}e-6`)
      console.log(`  D_interaction=${(damage.interactionPerCycle * 1e6).toFixed(3)}e-6`)

      expect(damage.interactionPerCycle).toBeGreaterThan(0)
      expect(damage.totalPerCycle).toBeGreaterThan(damage.fatiguePerCycle + damage.creepPerCycle)
    })

    it('总损伤 = 疲劳 + 蠕变 + 交互', () => {
      const p = makeParams()
      const life = evaluateLife(p)
      const sum = life.fatigueDamagePerCycle + life.creepDamagePerCycle + life.interactionDamagePerCycle

      expect(life.totalDamagePerCycle).toBeCloseTo(sum, 12)
    })

    it('蠕变损伤在高温下显著增加', () => {
      const mat = MATERIALS.H13
      const p_low = makeParams({ pouringTemp: 650 })
      const p_high = makeParams({ pouringTemp: 800 })

      const cycle_low = buildCycle(p_low, 60)
      const cycle_high = buildCycle(p_high, 60)

      const creep_low = computeCreepDamage(cycle_low, mat)
      const creep_high = computeCreepDamage(cycle_high, mat)

      console.log(`  蠕变损伤: 650℃=${(creep_low * 1e6).toFixed(3)}e-6, 800℃=${(creep_high * 1e6).toFixed(3)}e-6`)

      expect(creep_high).toBeGreaterThan(creep_low * 2)
    })
  })

  describe('4. 寿命预测与损伤累积', () => {
    it('预测寿命在合理范围内', () => {
      const life = evaluateLife(makeParams())
      expect(life.predictedLife).toBeGreaterThan(100)
      expect(life.predictedLife).toBeLessThan(500000)
      console.log(`  基准工况寿命: ${life.predictedLife} 次`)
    })

    it('不同材料给出不同寿命', () => {
      const life_H13 = evaluateLife(makeParams({ material: 'H13' }))
      const life_H11 = evaluateLife(makeParams({ material: 'H11' }))
      const life_SKD61 = evaluateLife(makeParams({ material: 'SKD61' }))

      console.log(`  H13: ${life_H13.predictedLife}, H11: ${life_H11.predictedLife}, SKD61: ${life_SKD61.predictedLife}`)

      expect(life_H13.predictedLife).not.toEqual(life_H11.predictedLife)
    })

    it('冷却时间延长 → 寿命略有变化', () => {
      const life_short = evaluateLife(makeParams({ coolingTime: 5 }))
      const life_long = evaluateLife(makeParams({ coolingTime: 25 }))

      console.log(`  冷却5s: ${life_short.predictedLife}次, 冷却25s: ${life_long.predictedLife}次`)

      expect(life_long.predictedLife).toBeGreaterThan(life_short.predictedLife * 0.8)
    })
  })

  describe('5. 裂纹位置与应力场', () => {
    it('estimateCrackPosition 返回有效归一化坐标', () => {
      const pos = estimateCrackPosition(makeParams())
      expect(pos.x).toBeGreaterThanOrEqual(0)
      expect(pos.x).toBeLessThanOrEqual(1)
      expect(pos.y).toBeGreaterThanOrEqual(0)
      expect(pos.y).toBeLessThanOrEqual(1)
    })

    it('裂纹位置受工艺参数影响', () => {
      const pos_cool = estimateCrackPosition(makeParams({ preheatTemp: 150, pouringTemp: 650 }))
      const pos_hot = estimateCrackPosition(makeParams({ preheatTemp: 300, pouringTemp: 800 }))

      console.log(`  冷工况裂纹: (${pos_cool.x.toFixed(3)}, ${pos_cool.y.toFixed(3)})`)
      console.log(`  热工况裂纹: (${pos_hot.x.toFixed(3)}, ${pos_hot.y.toFixed(3)})`)

      expect(pos_cool.x).not.toEqual(pos_hot.x)
    })
  })
})
