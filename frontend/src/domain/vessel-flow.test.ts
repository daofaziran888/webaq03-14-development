import { beforeEach, describe, expect, it } from 'vitest'

import { listRows, saveRows } from '@/data/local-store'
import { VESSEL_CLEAN_ROWS, VESSEL_DELIVERY_ROWS } from '@/data/vessel-seed'
import type { EntryRow } from '@/data/types'
import {
  BLANK_CLEAN_FIELD,
  BLANK_DELIVERY_FIELD,
  BLANK_GROUP_FIELD,
  BLANK_RESERVED_FIELD,
  BLANK_VESSEL_FIELD,
  blankTodoState,
  checkVesselUse,
  closeBlankReservation,
  closeReservationAndOpenBlank,
  confirmBlankByVessel,
  deliveryTodoState,
  deliveryUsedInBlank,
} from './delivery'
import { OPERATORS, type Operator } from './operator'

const zhang = OPERATORS.find((item) => item.id === 'op-zhang')!
const li = OPERATORS.find((item) => item.id === 'op-li')!
const wang = OPERATORS.find((item) => item.id === 'op-wang')!
const zhou = OPERATORS.find((item) => item.id === 'op-zhou')!

function seedBlank(overrides: Record<string, unknown> = {}): EntryRow {
  const row: EntryRow = {
    id: 1,
    status: '待确认',
    pending: true,
    abnormal: false,
    '空白编号': 'BL-1',
    '检测指标': '洗脱',
    '空白值': '0.002',
    '登记编号': 'BLAN-0001',
    '负责人': '张宁',
    '生效版本': '甲组待办',
    '附注': '',
    [BLANK_GROUP_FIELD]: '甲组',
    [BLANK_RESERVED_FIELD]: 'V-101',
    [BLANK_VESSEL_FIELD]: '',
    [BLANK_CLEAN_FIELD]: '',
    [BLANK_DELIVERY_FIELD]: '',
    ...overrides,
  }
  return row
}

beforeEach(() => {
  saveRows('clean', JSON.parse(JSON.stringify(VESSEL_CLEAN_ROWS)))
  saveRows('delivery', JSON.parse(JSON.stringify(VESSEL_DELIVERY_ROWS)))
  saveRows('blank', [seedBlank()])
})

describe('按已交付器皿核对清洗凭据', () => {
  it('A 瓶的清洗记录已撤回，不能凭旧记录确认', () => {
    // 把交付临时放回甲组，隔离出「清洗已撤回」这一条判定
    saveRows('delivery', [
      { ...VESSEL_DELIVERY_ROWS[0], '所属组': '甲组', '领取人': '张宁' },
      ...VESSEL_DELIVERY_ROWS.slice(1),
    ])
    const check = checkVesselUse(zhang, 'V-101', 91, 'DLV-1001')
    expect(check.ok).toBe(false)
    if (!check.ok) expect(check.reason).toContain('已撤回')
  })

  it('A 瓶已由乙组接手，甲组经办人不能拿乙组的清洗确认', () => {
    const check = checkVesselUse(zhang, 'V-101', 102, 'DLV-1001')
    expect(check.ok).toBe(false)
    if (!check.ok) expect(check.reason).toContain('乙组')
  })

  it('失去资格的王巡不能凭自己经办的 A 瓶清洗继续确认', () => {
    const check = checkVesselUse(wang, 'V-101', 102, 'DLV-1001')
    expect(check.ok).toBe(false)
    if (!check.ok) expect(check.reason).toContain('资格')
  })

  it('同名 B 瓶不能混用：乙组的 V-201 清洗不能批准甲组的 V-202', () => {
    const mismatch = checkVesselUse(zhang, 'V-202', 201, 'DLV-2002')
    expect(mismatch.ok).toBe(false)
    if (!mismatch.ok) expect(mismatch.reason).toContain('V-201')
  })

  it('甲组已核对 B 瓶 V-202 的清洗，可用它进入原 BL-1 并确认', () => {
    const result = confirmBlankByVessel(zhang, 1, 'V-202', 202, 'DLV-2002')
    expect(result.ok).toBe(true)
    const blank = listRows('blank')[0]
    expect(blank.status).toBe('已确认')
    expect(blank[BLANK_VESSEL_FIELD]).toBe('V-202')
    expect(blank[BLANK_CLEAN_FIELD]).toBe('CLEAN-0202')
    const delivery = listRows('delivery').find((row) => row['交付编号'] === 'DLV-2002')!
    expect(delivery['交付状态']).toBe('已使用')
    expect(deliveryUsedInBlank('DLV-2002')).toBe(true)
  })

  it('失去当前使用资格的原经办人不能继续为瓶子确认', () => {
    // 王巡资格已失效
    const check = checkVesselUse(wang, 'V-101', 102, 'DLV-1001')
    expect(check.ok).toBe(false)
    if (!check.ok) expect(check.reason).toContain('资格')
    const result = confirmBlankByVessel(wang, 1, 'V-101', 102, 'DLV-1001')
    expect(result.ok).toBe(false)
  })

  it('不能替另一组确认：甲组不能确认乙组的 BL-2', () => {
    saveRows('blank', [
      seedBlank(),
      seedBlank({
        id: 2,
        '空白编号': 'BL-2',
        [BLANK_GROUP_FIELD]: '乙组',
        [BLANK_RESERVED_FIELD]: 'V-201',
      }),
    ])
    const result = confirmBlankByVessel(zhang, 2, 'V-201', 201, 'DLV-2001')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain('乙组')
  })

  it('两组同时提交时各自核对各自组的凭据与结果', () => {
    saveRows('blank', [
      seedBlank(),
      seedBlank({ id: 2, '空白编号': 'BL-2', [BLANK_GROUP_FIELD]: '乙组', [BLANK_RESERVED_FIELD]: 'V-201' }),
    ])
    const first = confirmBlankByVessel(zhang, 1, 'V-202', 202, 'DLV-2002')
    expect(first.ok).toBe(true)
    const second = confirmBlankByVessel(li, 2, 'V-201', 201, 'DLV-2001')
    expect(second.ok).toBe(true)
    const rows = listRows('blank')
    expect(rows[0][BLANK_VESSEL_FIELD]).toBe('V-202')
    expect(rows[0][BLANK_CLEAN_FIELD]).toBe('CLEAN-0202')
    expect(rows[1][BLANK_VESSEL_FIELD]).toBe('V-201')
    expect(rows[1][BLANK_CLEAN_FIELD]).toBe('CLEAN-0201')
  })
})

describe('关闭预留与另开办理', () => {
  it('关闭针对 A 的预留后仍可从原入口另开 B 的待办', () => {
    const closed = closeBlankReservation(zhang, 1)
    expect(closed.ok).toBe(true)
    expect(listRows('blank')[0][BLANK_RESERVED_FIELD]).toBe('')
    const opened = closeReservationAndOpenBlank(zhang, 1, '洗脱瓶 B', 'V-202', 202, 'DLV-2002')
    expect(opened.ok).toBe(true)
    const rows = listRows('blank')
    expect(rows[0].status).toBe('已撤回')
    expect(rows[1]['空白编号']).toBe('BL-1-B')
    expect(rows[1].status).toBe('待确认')
    // B 尚未确认使用，交付方应看出尚未使用
    expect(deliveryUsedInBlank('DLV-2002')).toBe(false)
  })

  it('关闭预留不会改动另一组已接手的器皿信息', () => {
    const before = listRows('delivery').find((row) => row['交付编号'] === 'DLV-1001')!
    const result = closeBlankReservation(li, 1)
    expect(result.ok).toBe(false)
    const after = listRows('delivery').find((row) => row['交付编号'] === 'DLV-1001')!
    expect(after['所属组']).toBe(before['所属组'])
    expect(after['领取人']).toBe(before['领取人'])
    expect(after['交付状态']).toBe(before['交付状态'])
  })

  it('甲组无权关闭乙组取代件的预留', () => {
    saveRows('blank', [
      seedBlank({ id: 2, '空白编号': 'BL-2', [BLANK_GROUP_FIELD]: '乙组', [BLANK_RESERVED_FIELD]: 'V-201' }),
    ])
    const result = closeBlankReservation(zhang, 2)
    expect(result.ok).toBe(false)
  })
})

describe('重新进入后的待办辨识', () => {
  it('未确认的 BL-1 仍可补领，已确认后归为已确认', () => {
    expect(blankTodoState(zhang, 1)).toBe('可补领')
    confirmBlankByVessel(zhang, 1, 'V-202', 202, 'DLV-2002')
    expect(blankTodoState(zhang, 1)).toBe('已确认')
  })

  it('交付方看出 B 是否已用', () => {
    expect(deliveryTodoState('DLV-2002')).toBe('可补领')
    confirmBlankByVessel(zhang, 1, 'V-202', 202, 'DLV-2002')
    expect(deliveryTodoState('DLV-2002')).toBe('已确认')
  })
})
