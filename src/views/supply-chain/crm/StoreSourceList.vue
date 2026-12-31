<template>
  <el-empty v-if="data.status === 'NOT_CONNECTED'" description="来源待接入" />
  <el-empty v-else-if="data.status === 'CONFIRMED_EMPTY'" description="该门店暂无已核准的订货宝来源" />
  <template v-else>
    <el-descriptions v-for="(row, i) in data.items" :key="row.sourceObjectId || i" :column="2" border size="small" class="source-item">
      <el-descriptions-item label="订货宝客户 ID" :span="2">
        <strong>{{ row.sourceObjectId || '—' }}</strong>
        <el-tag v-if="row.status === 'ACTIVE'" class="sync-state" type="success" size="small">已关联</el-tag>
      </el-descriptions-item>
      <el-descriptions-item label="订货宝编号">{{ row.sourceCode }}{{ row.branch ? ' · ' + row.branch : '' }}</el-descriptions-item>
      <el-descriptions-item label="原客户编码">{{ row.customerCode }}</el-descriptions-item>
      <el-descriptions-item label="历史编码">{{ row.historicalCodes.join('、') || '—' }}</el-descriptions-item>
      <el-descriptions-item label="有效期" :span="2">
        {{ sourceTime(row.fromMs) }} 至 {{ sourceTime(row.untilMs) }}（不含结束时刻）
      </el-descriptions-item>
      <el-descriptions-item label="客户同步时间" :span="2">{{ sourceTime(row.syncedAt) }}</el-descriptions-item>
    </el-descriptions>
  </template>
</template>

<script setup lang="ts">
import { sourceTime, type StoreSources } from '@/api/core/crm-source-link'
defineProps<{ data: StoreSources }>()
</script>

<style scoped>
.sync-state { margin-inline-start: 8px; }
.source-item { margin-bottom: 12px; overflow-wrap: anywhere; }
</style>
