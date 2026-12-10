/**
 * 器皿交付与清洗凭据的跨模块数据层。
 *
 * 清洗记录（器皿清洗模块）是清洗事实的唯一来源；交付记录把「哪件器皿、归属哪一组、
 * 由谁领取、凭哪条清洗事实」显式落盘。两条同名瓶子必须靠器皿号和各自的清洗、交付
 * 记录区分，不能只按器皿名称匹配。
 *
 * 空白实验确认时必须引用一份仍然有效、且确实属于本次实际使用器皿的清洗凭据；
 * 交付归属和办理资格每次都以记录为准，不缓存任何人的历史权限。
 */

import { listRows, saveRows } from '@/data/local-store'
import type { ActionResult, EntryRow } from '@/data/types'
import type { Operator } from './operator'

export const DELIVERY_MODULE = 'delivery'
export const DELIVERY_ENTITY = '器皿交付'
export const DELIVERY_FIELDS = [
  '器皿号',
  '器皿名称',
  '交付编号',
  '所属组',
  '领取人',
  '交付状态',
  '清洗凭据编号',
  '使用空白编号',
  '交接说明',
]

/** 空白实验里指向实际使用器皿、清洗凭据和交付记录的字段。 */
export const BLANK_VESSEL_FIELD = '使用器皿号'
export const BLANK_CLEAN_FIELD = '清洗凭据编号'
export const BLANK_DELIVERY_FIELD = '交付编号'
export const BLANK_GROUP_FIELD = '办理组'
export const BLANK_RESERVED_FIELD = '预留器皿号'
export const BLANK_CHECK_FIELD = '核验说明'

export type DeliveryRow = EntryRow & {
  '器皿号': string
  '器皿名称': string
  '交付编号': string
  '所属组': string
  '领取人': string
  '交付状态': string
  '清洗凭据编号': string
  '使用空白编号': string
  '交接说明': string
}

export type VesselUse = {
  vesselNo: string
  vesselName: string
  cleanId: number
  cleanNo: string
  deliveryNo: string
}

export type Deliverable = {
  delivery: DeliveryRow
  clean: EntryRow
  vesselNo: string
  vesselName: string
}

export type VesselCheck =
  | { ok: true; use: VesselUse; clean: EntryRow; delivery: DeliveryRow }
  | { ok: false; reason: string }

export function listDeliveries(): DeliveryRow[] {
  return listRows(DELIVERY_MODULE) as DeliveryRow[]
}

export function deliveryByNo(deliveryNo: string): DeliveryRow | undefined {
  return listDeliveries().find((row) => String(row['交付编号'] ?? '') === deliveryNo)
}

export function deliveryForVessel(vesselNo: string): DeliveryRow | undefined {
  return listDeliveries().find((row) => String(row['器皿号'] ?? '') === vesselNo)
}

/** 器皿号唯一：两只同名瓶的清洗事实靠器皿号各自归属。 */
export function cleanRowsForVessel(vesselNo: string): EntryRow[] {
  if (!vesselNo) return []
  return listRows('clean').filter((row) => String(row['器皿号'] ?? '') === vesselNo)
}

export function activeCleanForVessel(vesselNo: string): EntryRow | undefined {
  return cleanRowsForVessel(vesselNo).find((row) => row.status === '已确认')
}

/** 清洗凭据编号顺延，避免详情页登记的凭据覆盖已有历史编号。 */
function nextCleanNumber(cleans: EntryRow[]): string {
  const max = cleans.reduce((top, row) => {
    const matched = /CLEAN-(\d+)/.exec(String(row['登记编号'] ?? ''))
    return matched ? Math.max(top, Number(matched[1])) : top
  }, 0)
  return `CLEAN-${String(max + 1).padStart(4, '0')}`
}

export function cleanById(cleanId: number): EntryRow | undefined {
  return listRows('clean').find((row) => Number(row.id) === cleanId)
}

/** 清洗凭据是否仍有效：已确认、未撤回，且器皿号一致。 */
export function cleanIsUsable(cleanId: number, vesselNo: string): boolean {
  const clean = cleanById(cleanId)
  return Boolean(clean && clean.status === '已确认' && String(clean['器皿号'] ?? '') === vesselNo)
}

/** 交付方视角：这件交付是否已经随一次已确认的空白实验实际使用。 */
export function deliveryUsedInBlank(deliveryNo: string): boolean {
  if (!deliveryNo) return false
  return listRows('blank').some(
    (row) =>
      String(row[BLANK_DELIVERY_FIELD] ?? '') === deliveryNo && String(row.status ?? '') === '已确认',
  )
}

export function blankUsingDelivery(deliveryNo: string): EntryRow | undefined {
  return listRows('blank').find(
    (row) =>
      String(row[BLANK_DELIVERY_FIELD] ?? '') === deliveryNo && String(row.status ?? '') === '已确认',
  )
}

export function blankUsingVessel(vesselNo: string): EntryRow | undefined {
  return listRows('blank').find(
    (row) =>
      String(row[BLANK_VESSEL_FIELD] ?? '') === vesselNo && String(row.status ?? '') === '已确认',
  )
}

/** 当前交付是否仍可办理：未使用、未关闭。 */
export function deliveryOpenForUse(delivery: DeliveryRow | undefined): boolean {
  return Boolean(delivery && ['待领取', '已领取'].includes(String(delivery['交付状态'] ?? '')))
}

/**
 * 按当次经办人资格筛出可办理的交付。
 * 归属组必须一致、经办人资格必须有效、交付必须仍开放、清洗凭据必须仍有效。
 */
export function deliverableCandidates(operator: Operator): Deliverable[] {
  if (operator.qualification !== '有效') return []
  return listDeliveries()
    .filter((delivery) => String(delivery['所属组'] ?? '') === operator.group)
    .filter((delivery) => deliveryOpenForUse(delivery))
    .map((delivery) => {
      const vesselNo = String(delivery['器皿号'] ?? '')
      const clean = activeCleanForVessel(vesselNo)
      if (!clean) return null
      return {
        delivery,
        clean,
        vesselNo,
        vesselName: String(delivery['器皿名称'] ?? ''),
      }
    })
    .filter((item): item is Deliverable => item !== null)
}

/**
 * 核对一次空白实验实际使用的器皿与清洗凭据。
 *
 * 这是「按已交付器皿核对清洗交付凭据」的核心判定：只看记录指向的器皿号、交付编号和
 * 清洗凭据编号；器皿名称相同不作数，其他组的清洗记录不能用来批准本组器皿。
 */
export function checkVesselUse(
  operator: Operator,
  vesselNo: string,
  cleanId: number,
  deliveryNo: string,
): VesselCheck {
  if (operator.qualification !== '有效') {
    return {
      ok: false,
      reason: `经办人 ${operator.name} 已失去当前使用资格，不能继续为器皿 ${vesselNo || '（未选择）'} 确认新的空白实验`,
    }
  }
  if (!vesselNo) {
    return { ok: false, reason: '没有选择本次实际使用的器皿。' }
  }
  const delivery = deliveryByNo(deliveryNo)
  if (!delivery) {
    return { ok: false, reason: `找不到交付编号 ${deliveryNo || '（空）'}，无法核对清洗凭据。` }
  }
  if (String(delivery['器皿号'] ?? '') !== vesselNo) {
    return {
      ok: false,
      reason: `交付 ${deliveryNo} 对应的是器皿 ${delivery['器皿号']}，与本次实际使用的 ${vesselNo} 不一致。`,
    }
  }
  if (String(delivery['所属组'] ?? '') !== operator.group) {
    return {
      ok: false,
      reason: `交付 ${deliveryNo} 已由${delivery['所属组']}接手（领取人 ${delivery['领取人'] || '未登记'}），${operator.group}的经办人只能查看历史凭据，不能为它确认新的实验。`,
    }
  }
  if (!deliveryOpenForUse(delivery)) {
    return {
      ok: false,
      reason: `交付 ${deliveryNo} 当前状态为「${delivery['交付状态']}」，不能再用于新的空白实验。`,
    }
  }
  const clean = cleanById(cleanId)
  if (!clean) {
    return { ok: false, reason: `找不到清洗凭据编号 ${cleanId}。` }
  }
  if (String(clean['器皿号'] ?? '') !== vesselNo) {
    return {
      ok: false,
      reason: `清洗凭据 ${clean['登记编号'] ?? cleanId} 属于器皿 ${clean['器皿号'] ?? '（未登记器皿号）'}，不能用它批准 ${vesselNo}。`,
    }
  }
  if (clean.status !== '已确认') {
    return {
      ok: false,
      reason: `清洗凭据 ${clean['登记编号'] ?? cleanId} 当前状态为「${clean.status}」；已撤回的清洗记录不能作为本次办理依据。`,
    }
  }
  if (String(delivery['清洗凭据编号'] ?? '') !== String(clean['登记编号'] ?? '')) {
    return {
      ok: false,
      reason: `交付 ${deliveryNo} 指向的清洗凭据是 ${delivery['清洗凭据编号'] || '（空）'}，与选中的 ${clean['登记编号'] ?? cleanId} 不一致。`,
    }
  }
  if (deliveryUsedInBlank(deliveryNo)) {
    const used = blankUsingDelivery(deliveryNo)
    return {
      ok: false,
      reason: `交付 ${deliveryNo} 已用于已确认的空白实验 ${used?.['空白编号'] ?? ''}，不能把同一份清洗依据再用到新的器皿上。`,
    }
  }
  return {
    ok: true,
    clean,
    delivery,
    use: {
      vesselNo,
      vesselName: String(delivery['器皿名称'] ?? ''),
      cleanId: Number(clean.id),
      cleanNo: String(clean['登记编号'] ?? ''),
      deliveryNo,
    },
  }
}

export function operatorCanHandleGroup(operator: Operator, group: string): boolean {
  return operator.qualification === '有效' && Boolean(group) && operator.group === group
}

/**
 * 按实际使用器皿确认一条待确认的空白实验。
 *
 * 允许后到的 B 瓶直接进入原待办（原预留的 A 瓶不做改动，也不使用 A 的清洗依据）；
 * 每组的结果各自检查自己组的交付，互不代领。
 */
export function confirmBlankByVessel(
  operator: Operator,
  blankId: number,
  vesselNo: string,
  cleanId: number,
  deliveryNo: string,
): ActionResult {
  const blanks = listRows('blank')
  const index = blanks.findIndex((row) => Number(row.id) === blankId)
  if (index < 0) {
    return { ok: false, message: `没有找到编号为 ${blankId} 的空白实验` }
  }
  const row = blanks[index]
  if (row.status === '已确认') {
    return { ok: false, message: `空白实验 ${row['空白编号'] ?? blankId} 已经确认，不能再次确认` }
  }
  if (row.status === '已撤回') {
    return { ok: false, message: `空白实验 ${row['空白编号'] ?? blankId} 已撤回，不能继续确认` }
  }
  const blankGroup = String(row[BLANK_GROUP_FIELD] ?? '')
  if (blankGroup && blankGroup !== operator.group) {
    return {
      ok: false,
      message: `空白实验 ${row['空白编号'] ?? blankId} 由${blankGroup}办理，${operator.group}的经办人不能替另一组确认。`,
    }
  }
  const check = checkVesselUse(operator, vesselNo, cleanId, deliveryNo)
  if (!check.ok) {
    return { ok: false, message: check.reason }
  }

  const reserved = String(row[BLANK_RESERVED_FIELD] ?? '')
  const blankNo = String(row['空白编号'] ?? blankId)
  const note =
    `实际使用 ${check.use.vesselName || '器皿'} ${check.use.vesselNo}；` +
    `清洗依据 ${check.use.cleanNo}（交付 ${check.use.deliveryNo}，${operator.group}已核对）` +
    (reserved && reserved !== check.use.vesselNo ? `；原预留 ${reserved} 未使用` : '')

  const updatedBlank: EntryRow = {
    ...row,
    [BLANK_VESSEL_FIELD]: check.use.vesselNo,
    [BLANK_CLEAN_FIELD]: check.use.cleanNo,
    [BLANK_DELIVERY_FIELD]: check.use.deliveryNo,
    [BLANK_GROUP_FIELD]: operator.group,
    [BLANK_CHECK_FIELD]: note,
    status: '已确认',
    pending: false,
    abnormal: false,
  }
  blanks[index] = updatedBlank
  saveRows('blank', blanks)

  const deliveries = listDeliveries().map((delivery) =>
    String(delivery['交付编号'] ?? '') === check.use.deliveryNo
      ? {
          ...delivery,
          '交付状态': '已使用',
          status: '已使用',
          '领取人': operator.name,
          '使用空白编号': blankNo,
        }
      : delivery,
  )
  saveRows(DELIVERY_MODULE, deliveries)

  return {
    ok: true,
    message: `空白实验 ${blankNo} 已确认：实际使用 ${check.use.vesselName || '器皿'} ${check.use.vesselNo}，清洗依据 ${check.use.cleanNo}（交付 ${check.use.deliveryNo}）。`,
  }
}

/**
 * 关闭针对旧器皿的预留。只清空本组空白记录上的预留，不改动另一组已接手的器皿信息。
 * 本组自己名下、尚未领取的预留交付同时置为已关闭。
 */
export function closeBlankReservation(operator: Operator, blankId: number): ActionResult {
  const blanks = listRows('blank')
  const index = blanks.findIndex((row) => Number(row.id) === blankId)
  if (index < 0) {
    return { ok: false, message: `没有找到编号为 ${blankId} 的空白实验` }
  }
  const row = blanks[index]
  if (row.status !== '待确认') {
    return { ok: false, message: `空白实验 ${row['空白编号'] ?? blankId} 当前不是待确认状态，不能关闭预留` }
  }
  const group = String(row[BLANK_GROUP_FIELD] ?? '')
  if (!operatorCanHandleGroup(operator, group)) {
    return {
      ok: false,
      message: `空白实验 ${row['空白编号'] ?? blankId} 由${group || '其他组'}办理，${operator.name} 只能查看，不能改动它预留的器皿信息。`,
    }
  }
  const reserved = String(row[BLANK_RESERVED_FIELD] ?? '')
  if (!reserved) {
    return { ok: false, message: `空白实验 ${row['空白编号'] ?? blankId} 没有需要关闭的器皿预留` }
  }
  blanks[index] = {
    ...row,
    [BLANK_RESERVED_FIELD]: '',
    [BLANK_CHECK_FIELD]: `已关闭针对 ${reserved} 的预留，等待按实际使用器皿核对`,
  }
  saveRows('blank', blanks)

  const deliveries = listDeliveries()
  const ownReserved = deliveries.find(
    (delivery) => String(delivery['器皿号'] ?? '') === reserved,
  )
  if (
    ownReserved &&
    String(ownReserved['所属组'] ?? '') === operator.group &&
    String(ownReserved['交付状态'] ?? '') === '待领取'
  ) {
    const next = deliveries.map((delivery) =>
      String(delivery['交付编号'] ?? '') === String(ownReserved['交付编号'] ?? '')
        ? { ...delivery, '交付状态': '已关闭', status: '已关闭' }
        : delivery,
    )
    saveRows(DELIVERY_MODULE, next)
  }
  return {
    ok: true,
    message: `已关闭空白实验 ${row['空白编号'] ?? blankId} 针对 ${reserved} 的预留；原清洗凭据仍保留供已受理实验回查。`,
  }
}

/**
 * 先关闭原器皿的预留，再从原入口另开一份 B 的待办。
 * 原空白记录转为已撤回；新记录只登记待办，不自动确认，仍需按 B 的清洗凭据核对。
 */
export function closeReservationAndOpenBlank(
  operator: Operator,
  blankId: number,
  vesselName: string,
  vesselNo: string,
  cleanId: number,
  deliveryNo: string,
): ActionResult {
  const blanks = listRows('blank')
  const index = blanks.findIndex((row) => Number(row.id) === blankId)
  if (index < 0) {
    return { ok: false, message: `没有找到编号为 ${blankId} 的空白实验` }
  }
  const row = blanks[index]
  if (row.status !== '待确认') {
    return { ok: false, message: `空白实验 ${row['空白编号'] ?? blankId} 当前不是待确认状态，不能另开办理` }
  }
  const group = String(row[BLANK_GROUP_FIELD] ?? '')
  if (!operatorCanHandleGroup(operator, group)) {
    return {
      ok: false,
      message: `空白实验 ${row['空白编号'] ?? blankId} 由${group || '其他组'}办理，${operator.name} 不能替另一组另开办理。`,
    }
  }
  const check = checkVesselUse(operator, vesselNo, cleanId, deliveryNo)
  if (!check.ok) {
    return { ok: false, message: check.reason }
  }
  const reserved = String(row[BLANK_RESERVED_FIELD] ?? '')
  const oldNo = String(row['空白编号'] ?? blankId)
  const newId = Math.max(0, ...listRows('blank').map((item) => Number(item.id) || 0)) + 1
  const newNo = `${oldNo}-B`
  const note = `从 ${oldNo} 的原入口另开：实际使用 ${vesselName || '器皿'} ${vesselNo}；清洗依据 ${check.use.cleanNo}（交付 ${deliveryNo}）`

  const next = [
    ...blanks.slice(0, index),
    {
      ...row,
      [BLANK_RESERVED_FIELD]: '',
      status: '已撤回',
      pending: false,
      abnormal: false,
      [BLANK_CHECK_FIELD]: `已关闭${reserved ? `针对 ${reserved} 的预留，` : ''}并从原入口另开 ${newNo}`,
    },
    {
      ...row,
      id: newId,
      '空白编号': newNo,
      [BLANK_VESSEL_FIELD]: vesselNo,
      [BLANK_CLEAN_FIELD]: check.use.cleanNo,
      [BLANK_DELIVERY_FIELD]: deliveryNo,
      [BLANK_GROUP_FIELD]: operator.group,
      [BLANK_RESERVED_FIELD]: '',
      [BLANK_CHECK_FIELD]: note,
      status: '待确认',
      pending: true,
      abnormal: false,
    },
    ...blanks.slice(index + 1),
  ]
  saveRows('blank', next)
  return {
    ok: true,
    message: `已关闭 ${oldNo} 的预留并另开 ${newNo}（使用 ${check.use.vesselName || '器皿'} ${vesselNo}，清洗依据 ${check.use.cleanNo}）。${newNo} 仍在待确认，需按已交付器皿核对后确认。`,
  }
}

/** 交付方办理：领取一件仍待领取的器皿。 */
export function claimDelivery(operator: Operator, deliveryNo: string): ActionResult {
  const delivery = deliveryByNo(deliveryNo)
  if (!delivery) return { ok: false, message: `找不到交付编号 ${deliveryNo}` }
  if (!operatorCanHandleGroup(operator, String(delivery['所属组'] ?? ''))) {
    return { ok: false, message: `交付 ${deliveryNo} 属于${delivery['所属组']}，${operator.name} 只能查看历史凭据，不能改动领取信息。` }
  }
  if (String(delivery['交付状态'] ?? '') !== '待领取') {
    return { ok: false, message: `交付 ${deliveryNo} 当前状态为「${delivery['交付状态']}」，不能重复领取。` }
  }
  const next = listDeliveries().map((row) =>
    String(row['交付编号'] ?? '') === deliveryNo
      ? { ...row, '交付状态': '已领取', status: '已领取', '领取人': operator.name }
      : row,
  )
  saveRows(DELIVERY_MODULE, next)
  return { ok: true, message: `交付 ${deliveryNo} 已由 ${operator.group} · ${operator.name} 领取。` }
}

/** 交付方办理：关闭交接（已使用件不可关闭）。 */
export function closeDelivery(operator: Operator, deliveryNo: string): ActionResult {
  const delivery = deliveryByNo(deliveryNo)
  if (!delivery) return { ok: false, message: `找不到交付编号 ${deliveryNo}` }
  if (!operatorCanHandleGroup(operator, String(delivery['所属组'] ?? ''))) {
    return { ok: false, message: `交付 ${deliveryNo} 属于${delivery['所属组']}，${operator.name} 只能查看，不能关闭。` }
  }
  if (String(delivery['交付状态'] ?? '') === '已使用') {
    return { ok: false, message: `交付 ${deliveryNo} 已随空白实验使用，不能关闭。` }
  }
  const next = listDeliveries().map((row) =>
    String(row['交付编号'] ?? '') === deliveryNo ? { ...row, '交付状态': '已关闭', status: '已关闭' } : row,
  )
  saveRows(DELIVERY_MODULE, next)
  return { ok: true, message: `交付 ${deliveryNo} 已关闭。` }
}

/**
 * 在交付详情登记一件器皿的清洗。写回清洗模块，仍是历史事实；
 * 成功后把交付指向这份新凭据，交付仍可继续办理。
 */
export function registerCleanForDelivery(
  operator: Operator,
  deliveryNo: string,
  method: string,
  date: string,
  note: string,
): ActionResult {
  const delivery = deliveryByNo(deliveryNo)
  if (!delivery) return { ok: false, message: `找不到交付编号 ${deliveryNo}` }
  if (!operatorCanHandleGroup(operator, String(delivery['所属组'] ?? ''))) {
    return { ok: false, message: `交付 ${deliveryNo} 属于${delivery['所属组']}，${operator.name} 只能查看历史凭据，不能改动该器皿的清洗记录。` }
  }
  if (!method.trim() || !date.trim()) {
    return { ok: false, message: '登记清洗需要填写清洗方式和清洗日期。' }
  }
  const cleans = listRows('clean')
  const id = Math.max(0, ...cleans.map((row) => Number(row.id) || 0)) + 1
  const cleanNo = nextCleanNumber(cleans)
  const vesselNo = String(delivery['器皿号'] ?? '')
  const vesselName = String(delivery['器皿名称'] ?? '')
  const clean: EntryRow = {
    id,
    status: '已确认',
    pending: false,
    abnormal: false,
    '器皿号': vesselNo,
    '器皿名称': vesselName,
    '清洗方式': method.trim(),
    '清洗日期': date,
    '登记编号': cleanNo,
    '负责人': operator.name,
    '生效版本': '当前交接',
    '附注': note.trim() || `交付 ${deliveryNo} 详情登记`,
  }
  saveRows('clean', [...cleans, clean])

  const next = listDeliveries().map((row) =>
    String(row['交付编号'] ?? '') === deliveryNo
      ? { ...row, '清洗凭据编号': cleanNo }
      : row,
  )
  saveRows(DELIVERY_MODULE, next)
  return {
    ok: true,
    message: `器皿 ${vesselNo} 已登记清洗 ${cleanNo}，交付 ${deliveryNo} 已指向该凭据，仍可交付该件。`,
  }
}

/** 详情页按交付编号或器皿号解析。 */
export function resolveDelivery(key: string): {
  delivery: DeliveryRow | undefined
  vesselNo: string
  vesselName: string
} {
  const byNo = deliveryByNo(key)
  if (byNo) {
    return {
      delivery: byNo,
      vesselNo: String(byNo['器皿号'] ?? ''),
      vesselName: String(byNo['器皿名称'] ?? ''),
    }
  }
  const byVessel = deliveryForVessel(key)
  if (byVessel) {
    return {
      delivery: byVessel,
      vesselNo: String(byVessel['器皿号'] ?? ''),
      vesselName: String(byVessel['器皿名称'] ?? ''),
    }
  }
  const numeric = Number(key)
  const byId = Number.isFinite(numeric)
    ? listDeliveries().find((row) => Number(row.id) === numeric)
    : undefined
  if (byId) {
    return {
      delivery: byId,
      vesselNo: String(byId['器皿号'] ?? ''),
      vesselName: String(byId['器皿名称'] ?? ''),
    }
  }
  const clean = cleanRowsForVessel(key)[0]
  return {
    delivery: undefined,
    vesselNo: key,
    vesselName: String(clean?.['器皿名称'] ?? ''),
  }
}

// ------------------------------------------------------------------
// 与通用工作台 domainFor() 的兼容出口
// 交付模块的领取/关闭/登记清洗由工作台按器皿办理，不走通用状态流转。
// ------------------------------------------------------------------

export const MODULE = DELIVERY_MODULE
export const ENTITY = DELIVERY_ENTITY
export const NAME = DELIVERY_ENTITY
export const OPERATION_TERM = '登记清洗'
export const FIELDS = DELIVERY_FIELDS
export const REQUIRED_FIELDS = ['器皿号', '器皿名称', '交付编号', '所属组']
export const STATUS_ORDER = ['待领取', '已领取', '已使用', '已关闭']
export const ACTION_RULES: Record<string, string> = {
  '领取交付': '已领取',
  '登记清洗': '已领取',
  '关闭交付': '已关闭',
}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}

// ------------------------------------------------------------------
// 待办与已确认交付的区分（经办重新进入后使用）
// ------------------------------------------------------------------

export type BlankTodoState = '可补领' | '已确认' | '已关闭预留' | '无权办理'

/**
 * 重新进入后判断一条空白待办现在还能做什么：
 * - 已确认 -> 直接回查实际使用器皿和清洗依据，不再当作可办理的待办；
 * - 仍待确认且有可用交付 -> 可补领（按实际交付器皿重新核对）；
 * - 预留已关闭、且本组也没有仍开放的干净交付 -> 已关闭预留；
 * - 其他组或资格失效 -> 只读。
 */
export function blankTodoState(operator: Operator, blankId: number): BlankTodoState {
  const blank = listRows('blank').find((row) => Number(row.id) === blankId)
  if (!blank) return '无权办理'
  if (blank.status === '已确认') return '已确认'
  const group = String(blank[BLANK_GROUP_FIELD] ?? '')
  if (!operatorCanHandleGroup(operator, group)) return '无权办理'
  const reserved = String(blank[BLANK_RESERVED_FIELD] ?? '')
  if (reserved) {
    return blank.status === '待确认' ? '可补领' : '已关闭预留'
  }
  const hasCleanCandidate = deliverableCandidates(operator).length > 0
  return hasCleanCandidate ? '可补领' : '已关闭预留'
}

/** 交付方重新进入：该件是否还有可补领的待办，还是已经确认过。 */
export function deliveryTodoState(deliveryNo: string): '可补领' | '已确认' | '已关闭' | '无记录' {
  const delivery = deliveryByNo(deliveryNo)
  if (!delivery) return '无记录'
  if (deliveryUsedInBlank(deliveryNo)) return '已确认'
  if (String(delivery['交付状态'] ?? '') === '已关闭') return '已关闭'
  return '可补领'
}

/** 一条空白记录已确认时实际使用的器皿与清洗依据；未确认返回 null。 */
export function confirmedVesselUse(blankId: number): VesselUse | null {
  const blank = listRows('blank').find((row) => Number(row.id) === blankId)
  if (!blank || blank.status !== '已确认') return null
  return {
    vesselNo: String(blank[BLANK_VESSEL_FIELD] ?? ''),
    vesselName: '',
    cleanId: 0,
    cleanNo: String(blank[BLANK_CLEAN_FIELD] ?? ''),
    deliveryNo: String(blank[BLANK_DELIVERY_FIELD] ?? ''),
  }
}
