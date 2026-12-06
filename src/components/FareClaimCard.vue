<script setup lang="ts">
import { computed, ref } from 'vue'
import type { FareClaim, Tone } from '../core/types'
import { bestAssignment, claimTotal, fareFunds, fundLabel, requestedSpend, selfPayCents, yuan } from '../domain/reimburse'
import { rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import MetricsStrip from './MetricsStrip.vue'

const props = defineProps<{ claim: FareClaim; remaining: Record<string, number> }>()
const app = useWorkspace()
const error = ref('')
const note = ref('')

const total = computed(() => claimTotal(props.claim.receipts, props.claim.assignment))
const self = computed(() => selfPayCents(props.claim.receipts, props.claim.assignment))
const spend = computed(() => requestedSpend(props.claim.receipts, props.claim.assignment))
const statusTone = computed<Tone>(() => props.claim.paidAt ? 'good' : props.claim.stampedAt ? 'warn' : 'neutral')
const statusText = computed(() => props.claim.paidAt ? '已领款' : props.claim.stampedAt ? '已盖章' : '草稿可挪')
const metrics = computed(() => [
  { label: '可领回', value: yuan(total.value), detail: props.claim.stampedAt ? '已盖章，归属锁定' : '草稿，盖章前可挪' },
  { label: '自付', value: yuan(self.value), detail: self.value > 0 ? '有自付，下午练习将取消' : '无需自付' },
])
const suggestion = computed(() => {
  if (props.claim.stampedAt) return
  const best = bestAssignment(props.claim.receipts, props.remaining)
  const bestTotal = claimTotal(props.claim.receipts, best)
  if (bestTotal <= total.value) return
  const moves = props.claim.receipts
    .filter(receipt => (props.claim.assignment[receipt.id] ?? '') !== best[receipt.id])
    .map(receipt => {
      const from = props.claim.assignment[receipt.id] ?? ''
      const to = best[receipt.id]
      if (!to) return `${receipt.label}改自付`
      return from ? `${receipt.label}改报${fundLabel(fareFunds, to)}` : `${receipt.label}报${fundLabel(fareFunds, to)}`
    })
  return { moves, total: bestTotal, self: selfPayCents(props.claim.receipts, best) }
})

function move(receiptId: string, event: Event) {
  note.value = ''
  error.value = workspace.assign(props.claim.id, receiptId, (event.target as HTMLSelectElement).value)
}
function applySuggestion() {
  note.value = ''
  error.value = workspace.suggest(props.claim.id)
}
function stamp() {
  note.value = ''
  error.value = workspace.stampClaim(props.claim.id)
}
function pay() {
  error.value = ''
  if (props.claim.paidAt) {
    note.value = `该单已于 ${rowTime(props.claim.paidAt)} 领款 ${yuan(props.claim.paidCents ?? 0)}，中断重试不会重复领款。`
    return
  }
  error.value = workspace.payClaim(props.claim.id)
}
</script>

<template>
  <section class="panel fare-card" data-testid="fare-card">
    <div class="actions"><h2>{{ claim.owner }}的垫付报销单</h2><StatusPill :tone="statusTone">{{ statusText }}</StatusPill></div>
    <div class="table-scroll"><table>
      <thead><tr><th>小票</th><th>实付</th><th>收取方</th><th>归属</th></tr></thead>
      <tbody><tr v-for="receipt in claim.receipts" :key="receipt.id">
        <td>{{ receipt.label }}</td>
        <td>{{ yuan(receipt.cents) }}</td>
        <td>{{ receipt.funds.map(id => fundLabel(fareFunds, id)).join('、') }}</td>
        <td>
          <select v-if="!claim.stampedAt" :value="claim.assignment[receipt.id] ?? ''" :disabled="app.state.role === 'reader'" @change="move(receipt.id, $event)">
            <option value="">自付</option>
            <option v-for="fund in receipt.funds" :key="fund" :value="fund">{{ fundLabel(fareFunds, fund) }}（剩 {{ yuan(remaining[fund] ?? 0) }}）</option>
          </select>
          <span v-else>{{ claim.assignment[receipt.id] ? fundLabel(fareFunds, claim.assignment[receipt.id]) : '自付' }}</span>
        </td>
      </tr></tbody>
    </table></div>
    <div v-if="!claim.stampedAt" class="actions fare-fit">
      <StatusPill v-for="fund in fareFunds" :key="fund.id" :tone="(spend[fund.id] ?? 0) > (remaining[fund.id] ?? 0) ? 'warn' : 'neutral'">
        {{ fund.label }}需 {{ yuan(spend[fund.id] ?? 0) }}／剩 {{ yuan(remaining[fund.id] ?? 0) }}
      </StatusPill>
    </div>
    <MetricsStrip :metrics="metrics" />
    <p v-if="self > 0" class="feedback" role="alert">还有自付 {{ yuan(self) }}，助教将撤掉下午的乘车练习。</p>
    <p v-if="suggestion" class="fare-suggest">建议：{{ suggestion.moves.join('，') }}，可领回 {{ yuan(suggestion.total) }}（自付 {{ yuan(suggestion.self) }}）。<button class="app-link fare-link" type="button" @click="applySuggestion">采用建议</button></p>
    <div class="actions action-row">
      <AppButton v-if="!claim.stampedAt" primary :disabled="app.state.role !== 'reviewer'" @click="stamp">盖章收票</AppButton>
      <AppButton v-else primary :disabled="app.state.role !== 'reviewer'" @click="pay">{{ claim.paidAt ? '重试领款' : '领款' }}</AppButton>
      <small v-if="claim.paidAt" class="muted">已于 {{ rowTime(claim.paidAt) }} 领款 {{ yuan(claim.paidCents ?? 0) }}</small>
      <small v-else-if="claim.stampedAt" class="muted">领款中断后重试不会重复领款。</small>
      <small v-else-if="app.state.role !== 'reviewer'" class="muted">请切换到复核员盖章。</small>
    </div>
    <p v-if="note" class="muted fare-note" role="status">{{ note }}</p>
    <p v-if="error" class="feedback" role="alert">{{ error }}</p>
  </section>
</template>
