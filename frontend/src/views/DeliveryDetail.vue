<template>
  <section class="page delivery-detail" data-testid="delivery-detail" :data-vessel="vesselNo">
    <header class="page-head">
      <div>
        <h2>器皿交付详情</h2>
        <p class="page-desc">
          {{ vesselName || '器皿' }} {{ vesselNo }} · 交付 {{ delivery?.['交付编号'] || '—' }} ·
          所属组 {{ delivery?.所属组 || '—' }} · 状态 {{ delivery?.交付状态 || '—' }}
        </p>
      </div>
      <div class="page-actions">
        <RouterLink
          v-if="promotedBlankNo"
          class="btn"
          :to="{ path: '/blank', query: { focus: promotedBlankNo } }"
          data-testid="go-blank-confirm"
        >
          去确认空白 {{ promotedBlankNo }}
        </RouterLink>
        <RouterLink class="btn" to="/delivery" data-testid="back-to-delivery-list">返回交付清单</RouterLink>
      </div>
    </header>

    <p class="gate-reason" data-testid="delivery-permission">{{ permissionNote }}</p>

    <form class="gate-form" @submit.prevent="registerClean">
      <label class="gate-field">
        <span>清洗方式</span>
        <input v-model="method" data-testid="detail-clean-method" :disabled="!canHandle" />
      </label>
      <label class="gate-field">
        <span>清洗日期</span>
        <input v-model="date" data-testid="detail-clean-date" :disabled="!canHandle" />
      </label>
      <label class="gate-field">
        <span>说明</span>
        <input v-model="note" data-testid="detail-clean-note" :disabled="!canHandle" />
      </label>
      <button class="btn primary" type="submit" data-testid="detail-register-clean" :disabled="!canHandle">
        登记清洗
      </button>
      <button
        class="btn"
        type="button"
        data-testid="detail-claim"
        :disabled="!canHandle || delivery?.交付状态 === '已领取' || delivery?.交付状态 === '已使用'"
        @click="claim"
      >
        领取交付
      </button>
      <button
        class="btn"
        type="button"
        data-testid="detail-close"
        :disabled="!canHandle || delivery?.交付状态 === '已使用' || delivery?.交付状态 === '已关闭'"
        @click="close"
      >
        关闭交付
      </button>
    </form>

    <p v-if="message" class="gate-result" :class="{ 'gate-error': !messageOk }" data-testid="detail-result">
      {{ message }}
    </p>

    <section class="gate-history">
      <h4>该件器皿的清洗凭据（按器皿号 {{ vesselNo }} 归属）</h4>
      <table class="data-table">
        <thead>
          <tr><th>清洗凭据</th><th>器皿号</th><th>清洗方式</th><th>清洗日期</th><th>状态</th><th>负责人</th></tr>
        </thead>
        <tbody>
          <tr v-for="clean in cleans" :key="clean.id" :data-testid="`detail-clean-${clean['登记编号']}`">
            <td>{{ clean['登记编号'] }}</td>
            <td>{{ clean['器皿号'] }}</td>
            <td>{{ clean['清洗方式'] }}</td>
            <td>{{ clean['清洗日期'] }}</td>
            <td>{{ clean.status }}</td>
            <td>{{ clean['负责人'] }}</td>
          </tr>
          <tr v-if="!cleans.length">
            <td colspan="6" class="empty-state">该器皿还没有登记清洗，可在上方登记后继续交付</td>
          </tr>
        </tbody>
      </table>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { activeOperator } from '@/api/operator-state'
import { submitClaimDelivery, submitCloseDelivery, submitRegisterClean } from '@/api/vessel-service'
import { listRows } from '@/data/local-store'
import { resolveDelivery } from '@/domain/delivery'
import { canHandle as operatorCanHandle } from '@/domain/operator'

const props = defineProps<{ vesselKey: string }>()

const delivery = ref(resolveDelivery(props.vesselKey).delivery)
const vesselNo = ref(resolveDelivery(props.vesselKey).vesselNo)
const vesselName = ref(resolveDelivery(props.vesselKey).vesselName)
const cleans = ref<ReturnType<typeof listRows>>([])
const method = ref('酸洗')
const date = ref('2026-12-10')
const note = ref('')
const message = ref('')
const messageOk = ref(true)

const canHandle = computed(() => {
  const current = delivery.value
  if (!current) return false
  return operatorCanHandle(activeOperator.value, String(current['所属组'] ?? ''))
})

/** 同组仍有待确认的空白时，交付详情给出直达入口，避免把先前凭据误用到新器皿。 */
const promotedBlankNo = computed(() => {
  const current = delivery.value
  if (!current || !canHandle.value) return ''
  const pendings = listRows('blank').filter(
    (row) =>
      String(row.status ?? '') === '待确认' &&
      String(row['办理组'] ?? '') === String(current['所属组'] ?? ''),
  )
  const preferred =
    pendings.find((row) => String(row['预留器皿号'] ?? '') === String(current['器皿号'] ?? '')) ??
    pendings[0]
  return String(preferred?.['空白编号'] ?? '')
})

const permissionNote = computed(() => {
  if (!delivery.value) return `器皿 ${vesselNo.value} 没有对应交付记录，只能查看清洗凭据。`
  if (activeOperator.value.qualification !== '有效') {
    return `${activeOperator.value.name} 已失去当前使用资格，只能查看，不能改动该器皿的清洗或领取信息。`
  }
  if (!canHandle.value) {
    return `交付 ${delivery.value['交付编号']} 属于${delivery.value['所属组']}，${activeOperator.value.group}只能查看，不能改动该器皿的清洗或领取信息。`
  }
  return `经办人 ${activeOperator.value.group} · ${activeOperator.value.name} 可办理该件交付。`
})

function refresh() {
  const resolved = resolveDelivery(props.vesselKey)
  delivery.value = resolved.delivery
  vesselNo.value = resolved.vesselNo
  vesselName.value = resolved.vesselName
  cleans.value = listRows('clean').filter((row) => String(row['器皿号'] ?? '') === vesselNo.value)
}

function report(ok: boolean, text: string) {
  messageOk.value = ok
  message.value = text
}

function registerClean() {
  if (!delivery.value) {
    report(false, `器皿 ${vesselNo.value} 没有对应交付记录，不能登记清洗。`)
    return
  }
  const result = submitRegisterClean(String(delivery.value['交付编号'] ?? ''), method.value, date.value, note.value)
  report(result.ok, result.message)
  refresh()
}

function claim() {
  if (!delivery.value) return
  const result = submitClaimDelivery(String(delivery.value['交付编号'] ?? ''))
  report(result.ok, result.message)
  refresh()
}

function close() {
  if (!delivery.value) return
  const result = submitCloseDelivery(String(delivery.value['交付编号'] ?? ''))
  report(result.ok, result.message)
  refresh()
}

onMounted(refresh)
</script>
