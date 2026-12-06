<script setup lang="ts">
import { computed, ref } from 'vue'
import { fareFunds, remainingFunds, yuan } from '../domain/reimburse'
import { useWorkspace, workspace } from '../store'
import FareClaimCard from './FareClaimCard.vue'

const app = useWorkspace()
const error = ref('')
const remaining = computed(() => remainingFunds(fareFunds, app.state.claims))
function add() {
  error.value = workspace.addClaim()
}
</script>

<template>
  <div class="fare-claims" data-testid="fare-claims">
    <section class="panel">
      <div class="actions"><h2>垫付车费报销</h2>
        <StatusPill v-for="fund in fareFunds" :key="fund.id" tone="neutral">{{ fund.label }}剩 {{ yuan(remaining[fund.id] ?? 0) }}</StatusPill>
      </div>
      <p>实付小票整票报一处：4 元票去程、返程都收，6 元票只认去程。草稿可挪，盖章后归属就定了；同时提交按剩余额度收票，领款中断后重试不会重复领款。</p>
      <div class="actions action-row">
        <AppButton :disabled="app.state.role === 'reader'" @click="add">新增报销单（模拟另一位讲师同时提交）</AppButton>
      </div>
      <p v-if="error" class="feedback" role="alert">{{ error }}</p>
    </section>
    <FareClaimCard v-for="claim in app.state.claims" :key="claim.id" :claim="claim" :remaining="remaining" />
  </div>
</template>
