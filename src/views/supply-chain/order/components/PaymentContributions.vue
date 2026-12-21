<template>
  <span v-if="!entries?.length">{{ label }}</span>
  <el-popover v-else placement="bottom-start" :width="328" trigger="click">
    <template #reference>
      <button type="button" class="contributors" :aria-label="label + '，查看回款贡献明细'" @click.stop>
        <span>{{ label }}</span>
        <el-icon><ArrowDown /></el-icon>
      </button>
    </template>
    <div class="summary">
      <strong>整单回款贡献 · {{ entries.length }} 笔</strong>
      <strong>{{ moneyText(total) }}</strong>
    </div>
    <ol>
      <li v-for="(entry, index) in entries" :key="index">
        <div class="entry">
          <strong>{{ entry.ownerName }}</strong>
          <strong class="amount">{{ moneyText(entry.amount) }}</strong>
        </div>
        <div v-if="entry.reversedAmount" class="meta">{{ reversalText(entry.amount, entry.reversedAmount) }}</div>
        <div class="meta">
          <span>{{ entry.departmentName || '部门待核' }}</span>
          <time>{{ entry.paymentTime ? displayDateTime(entry.paymentTime) : '日期待核' }}</time>
        </div>
        <small v-if="entry.basis === 'ORDER_OWNER'">历史记录沿用原订单业务员</small>
        <small v-else-if="entry.basis === 'CUSTOMER_SNAPSHOT'">按首次同步时的客户归属记录</small>
        <small v-else-if="entry.basis === 'PENDING'">回款归属待核</small>
      </li>
    </ol>
    <div class="note">按台账收款时间列示，绩效按订单结清时间计入。</div>
  </el-popover>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ArrowDown } from '@element-plus/icons-vue'
import type { PaymentContribution } from '@/api/core/order-register'
import { displayDateTime } from '@/utils/business-date'
import { moneyText, reversalText } from '@/utils/order-register-status'

const props = defineProps<{ names?: string[], entries?: PaymentContribution[] }>()
const label = computed(() => props.names?.join('、') ||
  [...new Set(props.entries?.map(item => item.ownerName))].join('、') || '-')
const total = computed(() => (props.entries ?? []).reduce(
  (sum, item) => sum + Math.round(Number(item.amount) * 100), 0) / 100)
</script>

<style scoped>
.contributors {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  max-width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--el-color-primary);
  font: inherit;
  cursor: pointer;
  vertical-align: middle;
}
.contributors span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.contributors .el-icon { flex: none; }
.summary, .entry, .meta { display: flex; justify-content: space-between; gap: 8px; }
.summary, .entry { color: var(--el-text-color-primary); font-variant-numeric: tabular-nums; }
ol { list-style: none; max-height: 300px; overflow: auto; padding: 0; margin: 8px 0 0; }
li { padding: 10px 0; border-top: 1px solid var(--el-border-color-lighter); }
.amount { color: var(--el-color-success-dark-2); }
.meta, small, .note { font-size: 12px; color: var(--el-text-color-secondary); }
.meta { margin-top: 4px; }
.note { border-top: 1px solid var(--el-border-color-lighter); padding-top: 8px; }
</style>
