import { MODULE_BY_KEY } from '@/data/modules'
import { allRows, listRows, resetRows, saveRows } from '@/data/local-store'
import type { ActionResult, EntryRow, ModuleMeta, OverviewResult, PageResult } from '@/data/types'
import { domainFor } from '@/domain'
import { currentOperator } from '@/domain/operator'

// 会写进数据的「往回走」动作：命中就把这条记录标成异常态，看板上能一眼看出来。
const NEGATIVE_ACTIONS = ['撤回', '撤销', '作废', '拒绝', '驳回', '停用', '忽略', '下线', '回滚']

export function moduleMeta(key: string): ModuleMeta {
  const meta = MODULE_BY_KEY.get(key)
  if (!meta) {
    throw new Error(`没有登记名为 ${key} 的业务模块`)
  }
  return meta
}

export function filterRows(rows: EntryRow[], filters: Record<string, string>): EntryRow[] {
  const pairs = Object.entries(filters).filter(([, value]) => value.trim() !== '')
  if (pairs.length === 0) {
    return rows
  }
  return rows.filter((row) =>
    pairs.every(([field, value]) => String(row[field] ?? '').includes(value.trim())),
  )
}

export function listEntries(key: string, filters: Record<string, string> = {}): PageResult {
  const matched = filterRows(listRows(key), filters)
  return { items: matched, total: matched.length, page: 1, size: matched.length }
}

export function createEntry(key: string, values: Record<string, string>): ActionResult {
  const meta = moduleMeta(key)
  const missing = domainFor(key).validate(values)
  if (missing.length) {
    return { ok: false, message: `缺少必填字段：${missing.join('、')}` }
  }
  // 交付行的领取/交付状态由器皿办理入口落盘，登记时不能先写成待领取以外的状态。
  if (key === 'delivery' && values['交付状态'] && !['待领取', '已领取'].includes(values['交付状态'].trim())) {
    return { ok: false, message: '登记交付时交付状态只能是「待领取」或「已领取」，使用与关闭须经器皿办理入口' }
  }
  const rows = listRows(key)
  const id = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1
  const filled: Record<string, string> = Object.fromEntries(
    meta.fields.map((field) => [field, values[field]?.trim() ?? '']),
  )
  // 新建空白实验按当次经办人的组落办理组，避免之后无人可辨归属。
  if (key === 'blank' && !filled['办理组']) {
    filled['办理组'] = currentOperator().group
  }
  const initialStatus = key === 'delivery' && filled['交付状态'] ? filled['交付状态'] : meta.statuses[0]
  const entry: EntryRow = {
    id,
    ...filled,
    status: initialStatus,
    pending: true,
    abnormal: false,
  }
  saveRows(key, [...rows, entry])
  return { ok: true, message: `${meta.entity}已登记` }
}

/** 这些动作必须按已交付器皿核对后经专门办理入口执行，不能走通用状态流转。 */
const VESSEL_GATE_ACTIONS = new Set(['按已交付器皿核对', '领取交付', '关闭交付', '登记清洗'])

export function runAction(key: string, id: number, action: string): ActionResult {
  const meta = moduleMeta(key)
  const target = domainFor(key).actionTarget(action)
  if (!target) {
    return { ok: false, message: `${meta.entity}没有登记「${action}」这个动作` }
  }
  if (VESSEL_GATE_ACTIONS.has(action)) {
    return {
      ok: false,
      message: `「${action}」需要按实际使用器皿核对交付与清洗凭据后，从器皿办理入口执行，不能直接流转为「${target}」`,
    }
  }
  // 空白实验的「已确认」只能由按已交付器皿核对的办理入口写入。
  if (key === 'blank' && target === '已确认') {
    return {
      ok: false,
      message: `空白实验不能通过「${action}」直接确认；请从「按已交付器皿核对」入口核对实际使用器皿与清洗凭据`,
    }
  }
  const rows = listRows(key)
  const index = rows.findIndex((row) => Number(row.id) === id)
  if (index < 0) {
    return { ok: false, message: `没有找到编号为 ${id} 的${meta.entity}` }
  }
  const lastStatus = meta.statuses[meta.statuses.length - 1]
  if (
    meta.key === 'blank' &&
    rows[index].status === '已确认' &&
    ['记录空白', '提交确认'].includes(action)
  ) {
    return { ok: false, message: `空白实验 ${rows[index]['空白编号']} 已确认，不能退回登记；如需按其他器皿办理，请从原入口另开` }
  }
  if (meta.key === 'delivery' && rows[index].status === '已使用' && target !== '已使用') {
    return { ok: false, message: `交付 ${rows[index]['交付编号']} 已随空白实验使用，不能改为「${target}」` }
  }
  const hold = meta.hold
  if (hold && action === hold.action) {
    const link = rows[index][hold.match_field]
    if (!link || listRows(hold.source).some(row => row[hold.match_field] === link && row.status === hold.source_status)) {
      return { ok: false, message: hold.message }
    }
  }
  const updated: EntryRow = {
    ...rows[index],
    status: target,
    pending: target !== lastStatus && target !== '已确认',
    abnormal: NEGATIVE_ACTIONS.some((verb) => action.startsWith(verb)),
  }
  const next = [...rows]
  next[index] = updated
  saveRows(key, next)
  return { ok: true, message: `${meta.entity}已${action}，当前状态「${target}」` }
}

export function resetModule(key: string): PageResult {
  resetRows(key)
  return listEntries(key)
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function exportEntries(
  key: string,
  filters: Record<string, string> = {},
): { filename: string; content: string } {
  const meta = moduleMeta(key)
  const header = ['id', ...meta.fields, 'status']
  const lines = [header.map(csvCell).join(',')]
  for (const row of filterRows(listRows(key), filters)) {
    lines.push([row.id, ...meta.fields.map((field) => row[field] ?? ''), row.status].map(csvCell).join(','))
  }
  return { filename: `${meta.key}.csv`, content: `\uFEFF${lines.join('\n')}` }
}

export function downloadEntries(key: string, filters: Record<string, string> = {}): void {
  const { filename, content } = exportEntries(key, filters)
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export function loadOverview(): OverviewResult {
  const rows = allRows()
  const modules = [...MODULE_BY_KEY.values()].map((meta) => {
    const entries = rows[meta.key] ?? []
    return {
      name: meta.name,
      created: entries.length,
      pending: entries.filter((row) => row.pending).length,
      abnormal: entries.filter((row) => row.abnormal).length,
    }
  })
  const cards = [
    { label: '业务模块', value: modules.length },
    { label: '登记总量', value: modules.reduce((sum, item) => sum + item.created, 0) },
    { label: '待处理', value: modules.reduce((sum, item) => sum + item.pending, 0) },
    { label: '异常量', value: modules.reduce((sum, item) => sum + item.abnormal, 0) },
  ]
  return { cards, modules }
}
