/**
 * 按已交付器皿办理空白实验的本地服务。
 *
 * 通用工作台的「按已交付器皿核对」「领取交付」「关闭交付」「登记清洗」都只做行内流转；
 * 真正的空白确认必须由这里按当次记录核对实际使用器皿、交付归属与仍有效的清洗凭据。
 */

import { listRows } from '@/data/local-store'
import type { ActionResult, EntryRow } from '@/data/types'
import {
  BLANK_GROUP_FIELD,
  BLANK_RESERVED_FIELD,
  blankTodoState,
  closeBlankReservation,
  closeDelivery,
  closeReservationAndOpenBlank,
  claimDelivery,
  confirmBlankByVessel,
  deliveryUsedInBlank,
  deliverableCandidates,
  listDeliveries,
  registerCleanForDelivery,
} from '@/domain/delivery'
import { canHandle, currentOperator, type Operator } from '@/domain/operator'

export type CandidateView = {
  deliveryNo: string
  vesselNo: string
  vesselName: string
  cleanNo: string
  cleanId: number
  group: string
  used: boolean
  reserved: boolean
}

export type GroupDeliveryView = {
  deliveryNo: string
  vesselNo: string
  vesselName: string
  status: string
  used: boolean
  blankNo: string
  claimable: boolean
}

export type OtherDeliveryView = {
  deliveryNo: string
  vesselNo: string
  vesselName: string
  group: string
  status: string
  used: boolean
  blankNo: string
}

export type HistoryView = {
  vesselNo: string
  vesselName: string
  cleanNo: string
  cleanId: number
  status: string
  owner: string
  group: string
  note: string
}

export type BlankGateOptions = {
  operator: Operator
  blank: EntryRow | undefined
  blankNo: string
  blankGroup: string
  reservedVessel: string
  candidates: CandidateView[]
  groupDeliveries: GroupDeliveryView[]
  otherDeliveries: OtherDeliveryView[]
  history: HistoryView[]
  canHandleBlank: boolean
  reason: string
  usedVessel: string
  usedCleanNo: string
  usedDeliveryNo: string
  /** 重新进入后的待办状态：可补领 / 已确认 / 已关闭预留 / 无权办理 */
  todoState: string
}

/** 汇总 BL-1 办理入口所需的当次信息；权限只按当前记录判断，不沿用任何旧角色。 */
export function blankGateOptions(blankId: number): BlankGateOptions {
  const operator = currentOperator()
  const blank = listRows('blank').find((row) => Number(row.id) === blankId)
  const blankGroup = String(blank?.[BLANK_GROUP_FIELD] ?? '')
  const reserved = String(blank?.[BLANK_RESERVED_FIELD] ?? '')
  const allowed = canHandle(operator, blankGroup)

  const candidates = deliverableCandidates(operator).map((item) => ({
    deliveryNo: String(item.delivery['交付编号'] ?? ''),
    vesselNo: item.vesselNo,
    vesselName: item.vesselName,
    cleanNo: String(item.clean['登记编号'] ?? ''),
    cleanId: Number(item.clean.id),
    group: String(item.delivery['所属组'] ?? ''),
    used: deliveryUsedInBlank(String(item.delivery['交付编号'] ?? '')),
    reserved: item.vesselNo === reserved,
  }))

  const groupDeliveries = listDeliveries()
    .filter((delivery) => String(delivery['所属组'] ?? '') === operator.group)
    .map((delivery) => ({
      deliveryNo: String(delivery['交付编号'] ?? ''),
      vesselNo: String(delivery['器皿号'] ?? ''),
      vesselName: String(delivery['器皿名称'] ?? ''),
      status: String(delivery['交付状态'] ?? ''),
      used: deliveryUsedInBlank(String(delivery['交付编号'] ?? '')),
      blankNo: String(delivery['使用空白编号'] ?? ''),
      claimable: ['待领取', '已领取'].includes(String(delivery['交付状态'] ?? '')),
    }))

  const otherDeliveries = listDeliveries()
    .filter((delivery) => String(delivery['所属组'] ?? '') !== operator.group)
    .map((delivery) => ({
      deliveryNo: String(delivery['交付编号'] ?? ''),
      vesselNo: String(delivery['器皿号'] ?? ''),
      vesselName: String(delivery['器皿名称'] ?? ''),
      group: String(delivery['所属组'] ?? ''),
      status: String(delivery['交付状态'] ?? ''),
      used: deliveryUsedInBlank(String(delivery['交付编号'] ?? '')),
      blankNo: String(delivery['使用空白编号'] ?? ''),
    }))

  const deliveryForVessel = new Map(
    listDeliveries().map((delivery) => [String(delivery['器皿号'] ?? ''), delivery]),
  )
  const history = listRows('clean')
    .filter((clean) => ['V-101', 'V-102', 'V-201', 'V-202'].includes(String(clean['器皿号'] ?? '')))
    .map((clean) => {
      const vesselNo = String(clean['器皿号'] ?? '')
      const delivery = deliveryForVessel.get(vesselNo)
      return {
        vesselNo,
        vesselName: String(clean['器皿名称'] ?? ''),
        cleanNo: String(clean['登记编号'] ?? ''),
        cleanId: Number(clean.id),
        status: String(clean.status ?? ''),
        owner: String(clean['负责人'] ?? ''),
        group: String(delivery?.['所属组'] ?? ''),
        note: String(clean['附注'] ?? ''),
      }
    })

  let reason = ''
  if (operator.qualification !== '有效') {
    reason = `${operator.name} 已失去当前使用资格，只能查看历史凭据。`
  } else if (!allowed) {
    reason = `当前记录由${blankGroup || '其他组'}办理，${operator.group}只能查看历史凭据，不能改动或确认。`
  } else if (blank?.status === '已确认') {
    reason = `空白实验 ${String(blank['空白编号'] ?? '')} 已确认，可回查实际使用器皿与清洗依据。`
  }

  return {
    operator,
    blank,
    blankNo: String(blank?.['空白编号'] ?? ''),
    blankGroup,
    reservedVessel: reserved,
    candidates,
    groupDeliveries,
    otherDeliveries,
    history,
    canHandleBlank: allowed && operator.qualification === '有效',
    reason,
    usedVessel: String(blank?.['使用器皿号'] ?? ''),
    usedCleanNo: String(blank?.['清洗凭据编号'] ?? ''),
    usedDeliveryNo: String(blank?.['交付编号'] ?? ''),
    todoState: blankTodoState(operator, blankId),
  }
}

export function submitBlankByVessel(
  blankId: number,
  vesselNo: string,
  cleanId: number,
  deliveryNo: string,
): ActionResult {
  return confirmBlankByVessel(currentOperator(), blankId, vesselNo, cleanId, deliveryNo)
}

export function submitCloseReservation(blankId: number): ActionResult {
  return closeBlankReservation(currentOperator(), blankId)
}

export function submitOpenBlankForVessel(
  blankId: number,
  vesselName: string,
  vesselNo: string,
  cleanId: number,
  deliveryNo: string,
): ActionResult {
  return closeReservationAndOpenBlank(currentOperator(), blankId, vesselName, vesselNo, cleanId, deliveryNo)
}

export function submitClaimDelivery(deliveryNo: string): ActionResult {
  return claimDelivery(currentOperator(), deliveryNo)
}

export function submitCloseDelivery(deliveryNo: string): ActionResult {
  return closeDelivery(currentOperator(), deliveryNo)
}

export function submitRegisterClean(
  deliveryNo: string,
  method: string,
  date: string,
  note: string,
): ActionResult {
  return registerCleanForDelivery(currentOperator(), deliveryNo, method, date, note)
}
