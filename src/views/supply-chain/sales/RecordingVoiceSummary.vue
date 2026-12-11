<template>
  <div class="voice-summary">
    <span v-if="enabled === false">本次规则已关闭无人声占比核验</span>
    <template v-else-if="activity">
      <strong v-if="activity.reviewReason">{{ voiceReviewLabel(activity.reviewReason) }} · 超过规则上限 {{ activity.maximumNoSpeechPercent }}%</strong>
      <span>无人声 {{ activity.noSpeechMs > 0 && activity.noSpeechMs < 1000 ? '不足 1 秒' : audioClock(activity.noSpeechMs) }}（{{ noSpeechPercentText(activity) }}）</span>
      <span>已分析录音 {{ audioClock(activity.measuredMs) }}</span>
    </template>
    <span v-else>暂无完整人声分析结果</span>
  </div>
</template>

<script setup lang="ts">
import { audioClock, noSpeechPercentText, voiceReviewLabel, type RecordingVoiceActivity } from '@/api/core/sales-fieldwork-review'
withDefaults(defineProps<{ activity?: RecordingVoiceActivity | null; enabled?: boolean | null }>(), { enabled: null })
</script>

<style scoped>
.voice-summary { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 12px; margin: 8px 0; font-size: 13px; color: #506477; font-variant-numeric: tabular-nums; }
.voice-summary strong { color: #855114; }
</style>
