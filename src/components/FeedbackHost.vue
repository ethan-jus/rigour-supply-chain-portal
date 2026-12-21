<template>
  <Teleport :to="target">
    <TransitionGroup name="toast" tag="aside" class="feedback-stack" aria-label="操作提示">
      <FeedbackToast v-for="notice in notices" :key="notice.id" :notice="notice" />
    </TransitionGroup>
  </Teleport>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, shallowRef } from 'vue'
import { notices } from '@/utils/feedback-state'
import FeedbackToast from './FeedbackToast.vue'

const target = shallowRef(document.fullscreenElement || document.body)
function retarget() {
  target.value = document.fullscreenElement || document.body
}
onMounted(() => document.addEventListener('fullscreenchange', retarget))
onUnmounted(() => document.removeEventListener('fullscreenchange', retarget))
</script>

<style scoped>
.feedback-stack {
  position: fixed;
  z-index: 2147483000;
  inset: calc(env(safe-area-inset-top, 0px) + 20px) 0 auto;
  margin-inline: auto;
  width: min(480px, calc(100% - 24px));
  display: grid;
  justify-items: center;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  pointer-events: none;
}
@media (prefers-reduced-motion: no-preference) {
  .toast-enter-active,
  .toast-leave-active,
  .toast-move {
    transition:
      opacity 0.16s,
      transform 0.16s;
  }
  .toast-enter-from,
  .toast-leave-to {
    opacity: 0;
    transform: translateY(-6px);
  }
}
</style>
