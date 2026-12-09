<template>
  <details v-if="signal && signal.durationMs > 0" class="silence-risk" @toggle="onToggle">
    <summary>录音风险 · 检出静音 {{ duration(signal.durationMs) }}</summary>
    <div v-if="expanded" class="silence-detail">
      <p>系统已将以下静音时段计入录音时长。销售提出申诉后，由风控试听复核。</p>
      <p v-if="!signal.complete">部分录音尚无静音检测数据。</p>
      <ul>
        <li v-for="period in signal.periods" :key="period.from">
          {{ displayDateTime(period.from) }} 至 {{ endTime(period) }}
          <span>{{ duration(Date.parse(period.to) - Date.parse(period.from)) }}</span>
          <slot name="period" :period="period" />
        </li>
      </ul>
    </div>
  </details>
  <p v-else class="silence-status">{{ signal?.complete ? '静音时长 00:00' : '本次录音的静音检测数据不完整' }}</p>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { audioClock, type RecordingSilence } from '@/api/core/sales-fieldwork-review'
import { displayDateTime } from '@/utils/business-date'

defineProps<{ signal?: RecordingSilence | null }>()
const expanded = ref(false)
const duration = (ms: number) => ms < 1000 ? `${ms} 毫秒` : audioClock(ms)
function onToggle(event: Event) { expanded.value = (event.currentTarget as HTMLDetailsElement).open }
function endTime(period: RecordingSilence['periods'][number]) {
  const from = displayDateTime(period.from), to = displayDateTime(period.to)
  return from.slice(0, 10) === to.slice(0, 10) ? to.slice(11) : to
}
</script>
<style scoped>
.silence-risk { margin: 8px 0; padding: 8px 12px; border-radius: 4px; background: #fff6e8; color: #774309; font-size: 13px; }
summary { cursor: pointer; font-weight: 600; }
.silence-detail { max-height: 140px; overflow: auto; }
.silence-detail p, .silence-status { margin: 6px 0; font-size: 13px; }
.silence-status { color: #586c80; }
ul { margin: 4px 0; padding-left: 18px; }
li { padding: 2px 0; font-variant-numeric: tabular-nums; }
li span { margin-left: 8px; }
</style>
