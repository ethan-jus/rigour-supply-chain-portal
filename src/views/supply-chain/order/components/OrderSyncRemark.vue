<template>
  <el-popover v-if="hasContent" trigger="click" placement="left" :width="440">
    <template #reference>
      <el-button link :type="protectedRecord ? 'warning' : 'primary'">
        {{ protectedRecord ? '人工确认 · 已保护' : '查看备注' }}
      </el-button>
    </template>
    <div class="sync-remark">
      <p v-if="review?.remark">{{ review.remark }}</p>
      <section v-for="item in review?.protections" :key="`${item.operationId}:${item.sourceNo}`">
        <p><strong>人工确认，自动同步不覆盖</strong></p>
        <p>{{ item.reason }}</p>
        <p>来源单号：{{ item.sourceNo }}</p>
        <p>记录时间：{{ displayDateTime(item.recordedAt) }}</p>
        <p>记录人：{{ item.recordedBy }}</p>
        <p>审计编号：{{ item.operationId }}</p>
      </section>
    </div>
  </el-popover>
  <span v-else>—</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { OrderSyncReview } from '@/api/core/order-register'
import { displayDateTime } from '@/utils/business-date'
const props = defineProps<{ review?: OrderSyncReview | null }>()
const protectedRecord = computed(() => Boolean(props.review?.protections?.length))
const hasContent = computed(() => Boolean(props.review?.remark) || protectedRecord.value)
</script>

<style scoped>
.sync-remark { max-height: 420px; overflow-y: auto; overflow-wrap: anywhere; white-space: pre-wrap; }
.sync-remark p { margin: 8px 0; }
.sync-remark section + section { border-top: 1px solid var(--el-border-color-light); margin-top: 12px; }
</style>
