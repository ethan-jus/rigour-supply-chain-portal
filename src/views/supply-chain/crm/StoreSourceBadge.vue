<template>
  <span class="store-origin" :class="badge.tone" :title="(props.candidate ? '搜索来源 · ' : '建档来源 · ') + badge.label">
    <svg v-if="badge.tone !== 'unknown'" width="14" height="14" viewBox="0 0 20 20" fill="none"
      stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
      <path v-if="badge.tone === 'amap'" d="M17.8 2.2 11.9 18 9 11 2 8.1Z M9 11l8-8" />
      <g v-else-if="badge.tone === 'tianditu'">
        <circle cx="10" cy="10" r="8" /><ellipse cx="10" cy="10" rx="3.5" ry="8" /><path d="M2 10h16" />
      </g>
      <path v-else d="m3 12 10-10a1 1 0 0 1 1.4 0L18 5.6a1 1 0 0 1 0 1.4L8 17l-6 1ZM11 4l5 5M3 12l5 5" />
    </svg>
    {{ badge.label }}
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ source?: string | null; candidate?: boolean }>()
const badge = computed(() => {
  switch (props.source) {
    case 'AMAP': return { tone: 'amap', label: '高德地图' }
    case 'TIANDITU': return { tone: 'tianditu', label: '天地图' }
    case 'MANUAL': return { tone: 'manual', label: '手动新增' }
    default: return { tone: 'unknown', label: '来源待确认' }
  }
})
</script>

<style scoped>
.store-origin {
  display: inline-flex;
  width: fit-content;
  max-width: 100%;
  flex: none;
  align-items: center;
  gap: 3px;
  vertical-align: middle;
  padding: 1px 6px;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  white-space: nowrap;
  border-radius: 5px;
}
.store-origin.amap { color: #1855a6; background-color: #edf4ff; }
.store-origin.tianditu { color: #086552; background-color: #e5f6f0; }
.store-origin.manual { color: #8b460e; background-color: #fff2e1; }
.store-origin.unknown { color: #525e69; background-color: #f0f2f4; }
</style>
