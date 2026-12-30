<template>
  <el-empty v-if="data.status === 'NOT_CONNECTED'" description="来源待接入" />
  <el-empty v-else-if="data.status === 'CONFIRMED_EMPTY'" description="该门店暂无已核准的订货宝来源" />
  <template v-else>
    <el-descriptions v-for="(row, i) in data.items" :key="i" :column="2" border size="small" class="source-item">
      <el-descriptions-item label="来源">{{ row.sourceName }} · {{ row.status === 'ACTIVE' ? '已核准' : '待复核' }}</el-descriptions-item>
      <el-descriptions-item label="订货宝编号">{{ row.sourceCode }}{{ row.branch ? ' · ' + row.branch : '' }}</el-descriptions-item>
      <el-descriptions-item label="原系统现用编码">{{ row.customerCode }}</el-descriptions-item>
      <el-descriptions-item label="历史编码">{{ row.historicalCodes.join('、') || '—' }}</el-descriptions-item>
      <el-descriptions-item label="有效期" :span="2">
        {{ sourceTime(row.fromMs) }} 至 {{ sourceTime(row.untilMs) }}（不含结束时刻）
      </el-descriptions-item>
      <el-descriptions-item label="最后同步" :span="2">{{ sourceTime(row.syncedAt) }}</el-descriptions-item>
    </el-descriptions>
  </template>
</template>

<script setup lang="ts">
import { sourceTime, type StoreSources } from '@/api/core/crm-source-link'
defineProps<{ data: StoreSources }>()
</script>

<style scoped>
.source-item { margin-bottom: 12px; overflow-wrap: anywhere; }
</style>
