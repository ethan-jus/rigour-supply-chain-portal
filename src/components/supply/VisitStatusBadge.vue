<template>
  <span class="visit-status" :data-status="assessment">{{ label ?? assessmentNames[assessment] ?? '待核' }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { assessmentNames } from '@/api/core/sales-fieldwork-report'

const props = defineProps<{ status: string; label?: string }>()
const assessment = computed(() => props.status === 'EFFECTIVE' ? 'VALID' : props.status)
</script>

<style scoped>
.visit-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 4px;
  background: #f0f2f4;
  color: #586572;
  font-size: 12px;
  font-weight: 550;
  line-height: 18px;
  white-space: nowrap;
}
.visit-status::before {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  content: '';
}
.visit-status[data-status='VISITED'] { background: #eaf1ff; color: #2e60aa; }
.visit-status[data-status='COMMUNICATED'] { background: #f3edfa; color: #704099; }
.visit-status[data-status='VALID'] { background: #e8f4ee; color: #267355; }
.visit-status[data-status='PENDING'] { background: #fff3dc; color: #88520d; }
.visit-status[data-status='INVALID'] { background: #fbecee; color: #a13545; }
.visit-status[data-status='IN_PROGRESS'] { background: #eaf1ff; color: #285caf; }
</style>
