import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import app from '../../api/app.js'
import db from '../../api/db.js'

let server: ReturnType<typeof app.listen>

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      resolve()
    })
  })
})

afterAll(async () => {
  db.prepare('DELETE FROM life_snapshots').run()
  db.prepare('DELETE FROM process_params').run()
  await new Promise<void>((resolve) => {
    server.close(() => resolve())
  })
})

describe('后端 API 集成测试', () => {
  describe('Bug 3 验证：寿命快照数据是否包含裂纹位置数值', () => {
    let processId: number

    it('1. 创建工艺参数成功', async () => {
      const res = await request(server)
        .post('/api/process')
        .send({
          name: '测试工艺',
          pouring_temp: 720,
          cooling_time: 12,
          mold_preheat: 220,
          cycle_time: 30,
          material: 'H13',
          notes: '集成测试',
        })

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.data.id).toBeTypeOf('number')
      processId = res.body.data.id
      console.log(`  [数据] 创建工艺 ID=${processId}`)
    })

    it('2. 保存快照时提交裂纹位置和应力分布数据', async () => {
      const res = await request(server)
        .post(`/api/process/${processId}/snapshots`)
        .send({
          cycles_run: 150,
          predicted_life: 15000,
          max_stress: 680.5,
          max_temp: 712.3,
          min_temp: 221.0,
          damage: 0.01,
          fatigue_damage: 0.008,
          creep_damage: 0.002,
          crack_x: 0.62,
          crack_y: 0.28,
          max_stress_x: 0.58,
          max_stress_y: 0.32,
          stress_field_json: JSON.stringify({ cols: 24, rows: 16, temps: [1, 2, 3], stresses: [4, 5, 6] }),
          field_summary_json: JSON.stringify({ maxStress: 680, maxStressX: 0.58, maxStressY: 0.32, hotSpots: [] }),
        })

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.data.id).toBeTypeOf('number')
      console.log(`  [数据] 创建快照 ID=${res.body.data.id}`)
    })

    it('3. 查询快照时裂纹位置和应力分布数据被正确返回', async () => {
      const res = await request(server).get(`/api/process/${processId}/snapshots`)

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(Array.isArray(res.body.data)).toBe(true)
      expect(res.body.data.length).toBe(1)

      const snapshot = res.body.data[0]

      console.log(`  [数据] 快照内容:`, JSON.stringify({
        crack_x: snapshot.crack_x,
        crack_y: snapshot.crack_y,
        max_stress_x: snapshot.max_stress_x,
        max_stress_y: snapshot.max_stress_y,
        has_stress_field: !!snapshot.stress_field_json,
        has_field_summary: !!snapshot.field_summary_json,
      }, null, 2))

      expect(snapshot.crack_x).toBe(0.62)
      expect(snapshot.crack_y).toBe(0.28)
      expect(snapshot.max_stress_x).toBe(0.58)
      expect(snapshot.max_stress_y).toBe(0.32)
      expect(snapshot.stress_field_json).toBeTypeOf('string')
      expect(snapshot.field_summary_json).toBeTypeOf('string')

      const field = JSON.parse(snapshot.stress_field_json)
      expect(field.cols).toBe(24)
      expect(field.rows).toBe(16)

      const summary = JSON.parse(snapshot.field_summary_json)
      expect(summary.maxStress).toBe(680)
      expect(summary.maxStressX).toBe(0.58)
    })

    it('4. 查询工艺列表正常', async () => {
      const res = await request(server).get('/api/process')
      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.data.length).toBe(1)
    })
  })

  describe('数据库字段完整性检查', () => {
    it('life_snapshots 表包含所有必要字段', () => {
      const columns = db.pragma('table_info(life_snapshots)') as Array<{ name: string }>
      const colNames = columns.map((c) => c.name)

      console.log(`  [数据] 表字段: ${colNames.join(', ')}`)

      const requiredFields = [
        'crack_x',
        'crack_y',
        'max_stress_x',
        'max_stress_y',
        'fatigue_damage',
        'creep_damage',
        'stress_field_json',
        'field_summary_json',
      ]

      for (const field of requiredFields) {
        expect(colNames).toContain(field)
      }
    })
  })
})
