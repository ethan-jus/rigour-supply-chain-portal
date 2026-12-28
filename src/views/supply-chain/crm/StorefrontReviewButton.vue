<template>
  <el-button type="primary" :loading="sending" @click="submit">申请人工审核</el-button>
  <span v-if="error" class="request-error" role="alert">{{ error }}</span>
</template>

<script setup lang="ts">
import { randomId } from '@/utils/random-id'
import { ref } from 'vue'
import { crmStoreApi, type StoreLead } from '@/api/core/crm-store'

const props = defineProps<{ lead: StoreLead }>()
const emit = defineEmits<{ submitted: [lead: StoreLead] }>()
const sending = ref(false)
const error = ref('')
const requestId = randomId()

async function submit() {
  if (sending.value || !props.lead.storefrontReviewAvailable) return
  sending.value = true
  error.value = ''
  try {
    const updated = await crmStoreApi.requestStorefrontReview(props.lead, requestId)
    emit('submitted', updated)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '申请未提交，请重试'
  } finally {
    sending.value = false
  }
}
</script>

<style scoped>
.request-error { display: block; margin-top: 8px; color: var(--el-color-danger); }
</style>
