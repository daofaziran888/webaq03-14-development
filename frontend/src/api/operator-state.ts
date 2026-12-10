import { ref } from 'vue'

import { OPERATORS, currentOperator, setCurrentOperator } from '@/domain/operator'

/** 当前经办人：页面共享的响应式引用，选择后立即生效并持久化。 */
export const activeOperator = ref(currentOperator())

export function chooseOperator(id: string): void {
  activeOperator.value = setCurrentOperator(id)
}

export const operatorChoices = OPERATORS
