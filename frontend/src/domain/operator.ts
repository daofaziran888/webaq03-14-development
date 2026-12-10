/**
 * 当次办理的操作人（实验员）与所属组。
 *
 * 器皿的交付归属、领取人和使用资格都记录在交付行本身；这里只表示「这一次是谁在办理」。
 * 当前经办人保存在 localStorage，刷新或重新进入后仍是同一个人，便于继续处理自己的待办。
 */

export type OperatorQualification = '有效' | '已失效'

export type Operator = {
  id: string
  group: string
  name: string
  qualification: OperatorQualification
}

export const OPERATORS: Operator[] = [
  { id: 'op-zhang', group: '甲组', name: '张宁', qualification: '有效' },
  { id: 'op-li', group: '乙组', name: '李澄', qualification: '有效' },
  { id: 'op-wang', group: '乙组', name: '王巡', qualification: '已失效' },
  { id: 'op-zhou', group: '丙组', name: '周循', qualification: '有效' },
]

const OPERATOR_KEY = 'lab-analysis-desk:operator'

export function operatorById(id: string): Operator {
  return OPERATORS.find((item) => item.id === id) ?? OPERATORS[0]
}

export function currentOperator(): Operator {
  if (typeof window === 'undefined' || !window.localStorage) {
    return OPERATORS[0]
  }
  const saved = window.localStorage.getItem(OPERATOR_KEY)
  return saved ? operatorById(saved) : OPERATORS[0]
}

export function setCurrentOperator(id: string): Operator {
  const operator = operatorById(id)
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(OPERATOR_KEY, operator.id)
  }
  return operator
}

export function operatorLabel(operator: Operator): string {
  return `${operator.group} · ${operator.name}`
}

/** 办理资格一律看当次记录：资格有效，且交付/空白记录上写明的组与经办人组一致。 */
export function canHandle(operator: Operator, group: string): boolean {
  return operator.qualification === '有效' && Boolean(group) && operator.group === group
}
