<template>
  <div class="modal-backdrop" data-testid="vessel-gate">
    <section class="modal vessel-gate" role="dialog" aria-label="按已交付器皿核对清洗凭据">
      <header class="gate-head">
        <div>
          <h3>按已交付器皿核对清洗凭据</h3>
          <p class="gate-sub">
            空白实验 {{ options.blankNo || '（未命名）' }} · 办理组 {{ options.blankGroup || '未指定' }} ·
            经办人 {{ operatorLabel(options.operator) }} · 待办状态 {{ options.todoState }}
          </p>
        </div>
        <button class="btn ghost" type="button" data-testid="vessel-gate-close" @click="$emit('close')">关闭</button>
      </header>

      <p v-if="options.reason" class="gate-reason" data-testid="vessel-gate-reason">{{ options.reason }}</p>

      <section v-if="options.blank?.status === '已确认'" class="gate-confirmed" data-testid="vessel-confirmed">
        <p>
          已确认：实际使用 {{ options.usedVessel || '—' }}，清洗依据
          {{ options.usedCleanNo || '—' }}，交付 {{ options.usedDeliveryNo || '—' }}。
        </p>
      </section>

      <section v-if="options.blank?.status !== '已确认'" class="gate-form" data-testid="vessel-form">
        <label class="gate-field">
          <span>实际使用器皿（按器皿号区分同名瓶）</span>
          <select v-model="selectedVessel" data-testid="vessel-select" :disabled="!options.canHandleBlank">
            <option value="">请选择实际使用器皿</option>
            <option v-for="candidate in options.candidates" :key="candidate.vesselNo" :value="candidate.vesselNo">
              {{ candidate.vesselName }} {{ candidate.vesselNo }} · 清洗 {{ candidate.cleanNo }} · 交付 {{ candidate.deliveryNo }}{{ candidate.reserved ? '（原预留）' : '' }}
            </option>
          </select>
        </label>

        <article v-if="selected" class="gate-selected" data-testid="vessel-selected">
          <p><strong>{{ selected.vesselName }} {{ selected.vesselNo }}</strong>（器皿号 {{ selected.vesselNo }}）</p>
          <p>清洗凭据：{{ selected.cleanNo }}（编号 {{ selected.cleanId }}，状态已确认）</p>
          <p>交付：{{ selected.deliveryNo }}，所属组 {{ selected.group }}</p>
          <p v-if="selected.reserved" class="gate-note">这是原办理预留的器皿</p>
          <p v-else-if="options.reservedVessel" class="gate-note">原预留 {{ options.reservedVessel }} 不使用，改用本器皿</p>
          <p v-else class="gate-note">原预留已关闭；本次按实际交付的该件器皿确认</p>
        </article>

        <div class="gate-actions">
          <button
            class="btn primary"
            type="button"
            data-testid="confirm-vessel"
            :disabled="!options.canHandleBlank || !selected"
            @click="confirmUse"
          >
            按已交付器皿确认
          </button>
          <button
            class="btn"
            type="button"
            data-testid="close-reservation"
            :disabled="!options.canHandleBlank || !options.reservedVessel"
            @click="closeReservation"
          >
            关闭针对原器皿的预留
          </button>
          <button
            class="btn"
            type="button"
            data-testid="open-new-blank"
            :disabled="!options.canHandleBlank || !selected"
            @click="openNewBlank"
          >
            关闭预留并另开本器皿的办理
          </button>
        </div>

        <p v-if="!options.canHandleBlank" class="gate-readonly" data-testid="vessel-readonly">
          当前只能查看历史凭据，不能改动器皿信息或确认新的实验。
        </p>
      </section>

      <p v-if="message" class="gate-result" :class="{ 'gate-error': !messageOk }" data-testid="vessel-result">
        {{ message }}
      </p>

      <section class="gate-history">
        <h4>历史清洗与领取凭据（只读回查）</h4>
        <table class="data-table">
          <thead>
            <tr><th>器皿号</th><th>器皿名称</th><th>清洗凭据</th><th>状态</th><th>经办人</th><th>归属组</th><th>说明</th></tr>
          </thead>
          <tbody>
            <tr v-for="item in options.history" :key="item.cleanNo" :data-testid="`history-${item.cleanNo}`">
              <td>{{ item.vesselNo }}</td>
              <td>{{ item.vesselName }}</td>
              <td>{{ item.cleanNo }}</td>
              <td>{{ item.status }}</td>
              <td>{{ item.owner }}</td>
              <td>{{ item.group || '—' }}</td>
              <td>{{ item.note || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="gate-other">
        <h4>本组交付：B 是否已用</h4>
        <p v-for="item in bGroupDeliveries" :key="item.deliveryNo" :data-testid="`group-b-${item.deliveryNo}`">
          {{ item.vesselName }} {{ item.vesselNo }} · 交付 {{ item.deliveryNo }} · {{ item.status }} ·
          {{ item.used ? `已随空白 ${item.blankNo} 使用` : item.claimable ? '仍可补领，尚未使用' : '已关闭，尚未使用' }}
        </p>
        <p v-if="!bGroupDeliveries.length">本组暂无 B 瓶交付</p>
      </section>

      <section class="gate-other">
        <h4>其他组已接手的器皿（只读）</h4>
        <p v-for="item in options.otherDeliveries" :key="item.deliveryNo" :data-testid="`other-${item.deliveryNo}`">
          {{ item.vesselName }} {{ item.vesselNo }} · 交付 {{ item.deliveryNo }} · {{ item.group }} · {{ item.status }}
          <span v-if="item.used">（已随 {{ item.blankNo }} 使用）</span>
        </p>
      </section>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  blankGateOptions,
  submitBlankByVessel,
  submitCloseReservation,
  submitOpenBlankForVessel,
  type BlankGateOptions,
} from '@/api/vessel-service'
import { operatorLabel } from '@/domain/operator'

const props = defineProps<{ blankId: number }>()
const emit = defineEmits<{ (event: 'close'): void; (event: 'done'): void }>()

const bGroupDeliveries = computed(() =>
  options.value.groupDeliveries.filter((item) => item.vesselName.includes('B')),
)

const options = ref<BlankGateOptions>(blankGateOptions(props.blankId))
const selectedVessel = ref('')
const message = ref('')
const messageOk = ref(true)

const selected = computed(() =>
  options.value.candidates.find((candidate) => candidate.vesselNo === selectedVessel.value),
)

function refresh() {
  options.value = blankGateOptions(props.blankId)
}

function report(ok: boolean, text: string) {
  messageOk.value = ok
  message.value = text
}

function confirmUse() {
  if (!selected.value) return
  const result = submitBlankByVessel(
    props.blankId,
    selected.value.vesselNo,
    selected.value.cleanId,
    selected.value.deliveryNo,
  )
  report(result.ok, result.message)
  refresh()
  if (result.ok) emit('done')
}

function closeReservation() {
  const result = submitCloseReservation(props.blankId)
  report(result.ok, result.message)
  refresh()
  if (result.ok) emit('done')
}

function openNewBlank() {
  if (!selected.value) return
  const result = submitOpenBlankForVessel(
    props.blankId,
    selected.value.vesselName,
    selected.value.vesselNo,
    selected.value.cleanId,
    selected.value.deliveryNo,
  )
  report(result.ok, result.message)
  refresh()
  if (result.ok) emit('done')
}

onMounted(refresh)
</script>
