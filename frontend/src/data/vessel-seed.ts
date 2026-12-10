import type { EntryRow } from './types'

/**
 * 器皿交付与清洗凭据的示例数据。
 *
 * 场景：
 * - BL-1（甲组，待确认）原先预留洗脱瓶 A（V-101）。A 瓶已被乙组接手：
 *   甲组张宁名下的原始清洗记录 CLEAN-0091 已撤回，但仍作为历史事实保留；
 *   乙组接手后凭据为 CLEAN-0102（王巡经办，王巡资格已失效）。
 *   甲组仍用旧经办人的清洗事实、或改用乙组凭据都会被拒绝，只能改用本组实际收到的 B 瓶。
 * - 先到的 B 瓶 V-201 已由乙组接手（DLV-2001）；随后同名 B 瓶 V-202 送到甲组，
 *   甲组张宁已实际收到并核对清洗凭据 CLEAN-0202（DLV-2002）。
 * - 两只同名 B 瓶靠器皿号 V-201 / V-202 各自对应清洗和领取记录，旧经办人的清洗事实保留。
 * - 生产交付清单共 210 笔交付、210 条清洗（4 条场景清洗 + 206 条生产清洗），器皿号 V-301 起
 *   连续编号。清单末件 V-507 尚未登记清洗，需在详情页登记后才能继续交付；详情页登记按现有
 *   最大编号顺延，不会覆盖历史凭据。
 */

const PRODUCTION_CLEAN_COUNT = 206
const PRODUCTION_DELIVERY_COUNT = 207

const PRODUCTION_CLEANS: EntryRow[] = Array.from({ length: PRODUCTION_CLEAN_COUNT }, (_, index) => {
  const id = 1000 + index
  const vesselNo = `V-${String(301 + index).padStart(3, '0')}`
  return {
    id,
    status: '已确认',
    pending: false,
    abnormal: false,
    '器皿号': vesselNo,
    '器皿名称': index % 2 === 0 ? '容量瓶' : '三角瓶',
    '清洗方式': index % 3 === 0 ? '酸洗' : '超声清洗',
    '清洗日期': '2026-11-28',
    '登记编号': `CLEAN-${String(id).padStart(4, '0')}`,
    '负责人': '清洗组',
    '生效版本': '生产交付',
    '附注': '生产交付清单',
  } satisfies EntryRow
})

export const VESSEL_CLEAN_ROWS: EntryRow[] = [
  {
    id: 91,
    status: '已撤回',
    pending: false,
    abnormal: true,
    '器皿号': 'V-101',
    '器皿名称': '洗脱瓶 A',
    '清洗方式': '酸洗',
    '清洗日期': '2026-11-20',
    '登记编号': 'CLEAN-0091',
    '负责人': '张宁',
    '生效版本': '甲组首次交付',
    '附注': '甲组张宁经办的原始清洗事实，记录已撤回但保留供回查',
  },
  {
    id: 102,
    status: '已确认',
    pending: false,
    abnormal: false,
    '器皿号': 'V-101',
    '器皿名称': '洗脱瓶 A',
    '清洗方式': '酸洗',
    '清洗日期': '2026-11-22',
    '登记编号': 'CLEAN-0102',
    '负责人': '王巡',
    '生效版本': '乙组接手版本',
    '附注': '乙组从甲组接手 A 瓶后重新清洗；王巡现资格已失效，事实保留',
  },
  {
    id: 201,
    status: '已确认',
    pending: false,
    abnormal: false,
    '器皿号': 'V-201',
    '器皿名称': '洗脱瓶 B',
    '清洗方式': '超声清洗',
    '清洗日期': '2026-11-25',
    '登记编号': 'CLEAN-0201',
    '负责人': '李澄',
    '生效版本': '乙组交付版本',
    '附注': '先到的同名 B 瓶，乙组已接手；甲组不能凭它确认',
  },
  {
    id: 202,
    status: '已确认',
    pending: false,
    abnormal: false,
    '器皿号': 'V-202',
    '器皿名称': '洗脱瓶 B',
    '清洗方式': '超声清洗',
    '清洗日期': '2026-11-26',
    '登记编号': 'CLEAN-0202',
    '负责人': '张宁',
    '生效版本': '甲组交付版本',
    '附注': '后到的同名 B 瓶，甲组已实际收到并核对清洗凭据',
  },
  ...PRODUCTION_CLEANS,
]

export const VESSEL_DELIVERY_ROWS: EntryRow[] = [
  {
    id: 1,
    status: '已领取',
    pending: false,
    abnormal: false,
    '器皿号': 'V-101',
    '器皿名称': '洗脱瓶 A',
    '交付编号': 'DLV-1001',
    '所属组': '乙组',
    '领取人': '王巡',
    '交付状态': '已领取',
    '清洗凭据编号': 'CLEAN-0102',
    '使用空白编号': '',
    '交接说明': '原 BL-1 预留的洗脱瓶 A 已由乙组从甲组接手；甲组原清洗 CLEAN-0091 已撤回（保留供回查），现凭据为 CLEAN-0102',
  },
  {
    id: 2,
    status: '已领取',
    pending: false,
    abnormal: false,
    '器皿号': 'V-201',
    '器皿名称': '洗脱瓶 B',
    '交付编号': 'DLV-2001',
    '所属组': '乙组',
    '领取人': '李澄',
    '交付状态': '已领取',
    '清洗凭据编号': 'CLEAN-0201',
    '使用空白编号': '',
    '交接说明': '先到的同名 B 瓶，乙组已接手；甲组不能凭它确认',
  },
  {
    id: 3,
    status: '已领取',
    pending: false,
    abnormal: false,
    '器皿号': 'V-202',
    '器皿名称': '洗脱瓶 B',
    '交付编号': 'DLV-2002',
    '所属组': '甲组',
    '领取人': '张宁',
    '交付状态': '已领取',
    '清洗凭据编号': 'CLEAN-0202',
    '使用空白编号': '',
    '交接说明': '后到的同名 B 瓶，甲组已实际收到并核对清洗凭据',
  },
  // 生产交付挂在最末件的清洗登记之后；delivery id 与清洗 id 各自独立编号。
  ...Array.from({ length: PRODUCTION_DELIVERY_COUNT }, (_, index) => {
    const id = 4 + index
    const vesselNo = `V-${String(301 + index).padStart(3, '0')}`
    const cleanId = 1000 + index
    return {
      id,
      status: '待领取',
      pending: true,
      abnormal: false,
      '器皿号': vesselNo,
      '器皿名称': index % 2 === 0 ? '容量瓶' : '三角瓶',
      '交付编号': `DLV-${String(300 + index + 1).padStart(4, '0')}`,
      '所属组': '甲组',
      '领取人': '',
      '交付状态': '待领取',
      '清洗凭据编号': index < PRODUCTION_CLEAN_COUNT ? `CLEAN-${String(cleanId).padStart(4, '0')}` : '',
      '使用空白编号': '',
      '交接说明':
        index === 0
          ? '生产交付清单首件'
          : index === PRODUCTION_DELIVERY_COUNT - 1
            ? '生产交付清单末件；尚未登记清洗，可在详情登记后继续交付'
            : '生产交付清单',
    } satisfies EntryRow
  }),
]

export const FIRST_DELIVERY_VESSEL = 'V-301'
export const LAST_DELIVERY_VESSEL = `V-${301 + PRODUCTION_DELIVERY_COUNT - 1}`
export const DELIVERY_BATCH_SIZE = VESSEL_DELIVERY_ROWS.length
