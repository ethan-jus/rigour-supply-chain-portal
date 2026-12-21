<template>
  <section
    :class="['feedback-toast', notice.tone]"
    :role="notice.tone === 'error' ? 'alert' : 'status'"
    aria-atomic="true"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
    @focusin="focused = true"
    @focusout="focused = false"
  >
    <component :is="icons[notice.tone]" class="symbol" aria-hidden="true" />
    <div class="content">
      <span class="sr-only">{{ labels[notice.tone] }}，</span>{{ notice.message }}
      <details
        v-if="notice.requestId"
        @toggle="expanded = ($event.target as HTMLDetailsElement).open"
      >
        <summary>问题追踪编号</summary>
        <code>{{ notice.requestId }}</code>
      </details>
    </div>
    <button
      type="button"
      :aria-label="'关闭' + labels[notice.tone] + '提示'"
      @click="dismissNotice(notice.id)"
    >
      <Close aria-hidden="true" />
    </button>
  </section>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, watchEffect } from 'vue'
import {
  CircleCheckFilled,
  CircleCloseFilled,
  InfoFilled,
  WarningFilled,
  Close,
} from '@element-plus/icons-vue'
import { dismissNotice, type Notice } from '@/utils/feedback-state'

const props = defineProps<{ notice: Notice }>()
const icons = {
  success: CircleCheckFilled,
  info: InfoFilled,
  warning: WarningFilled,
  error: CircleCloseFilled,
}
const labels = { success: '成功', info: '信息', warning: '警告', error: '错误' }
const hovered = ref(false),
  focused = ref(false),
  expanded = ref(false),
  hidden = ref(document.hidden)
function visibility() {
  hidden.value = document.hidden
}
onMounted(() => document.addEventListener('visibilitychange', visibility))
onUnmounted(() => document.removeEventListener('visibilitychange', visibility))

let revision = -1
let remaining = 0
watchEffect((cleanup) => {
  const n = props.notice
  if (revision !== n.revision) {
    revision = n.revision
    remaining = n.duration
  }
  if (hovered.value || focused.value || expanded.value || hidden.value || !n.duration) return
  const started = Date.now()
  const timer = setTimeout(() => dismissNotice(n.id), remaining)
  cleanup(() => {
    clearTimeout(timer)
    remaining = Math.max(0, remaining - (Date.now() - started))
  })
})
</script>

<style scoped lang="scss">
@use '@/assets/styles/variables' as *;
.feedback-toast {
  --tone: #{$color-primary};
  &.success {
    --tone: #{$color-success};
  }
  &.warning {
    --tone: #b45309;
  }
  &.error {
    --tone: #{$color-danger};
  }
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr) 28px;
  align-items: start;
  gap: 10px;
  max-width: 100%;
  box-sizing: border-box;
  pointer-events: auto;
  padding: 12px 10px 12px 16px;
  background: $color-bg-white;
  border: 1px solid $color-border-base;
  box-shadow:
    0 2px 4px #0f172a08,
    0 8px 28px #0f172a21;
  border-radius: 12px;
  font: 500 14px/22px var(--app-font-family, sans-serif);
  color: $color-text-primary;
  text-align: left;
  letter-spacing: normal;
}
.symbol {
  width: 20px;
  height: 20px;
  margin-top: 1px;
  color: var(--tone);
}
.content {
  overflow-wrap: anywhere;
  white-space: pre-line;
  max-height: 22dvh;
  overflow: auto;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin: -3px 0;
  cursor: pointer;
  border: 0;
  background: transparent;
  color: #64748b;
  border-radius: 6px;
  &:hover {
    color: $color-text-primary;
    background: $color-bg-muted;
  }
  svg {
    width: 16px;
    height: 16px;
  }
}
details {
  margin-top: 4px;
  font: 400 12px/18px var(--app-font-family, sans-serif);
  color: #52637a;
}
summary {
  cursor: pointer;
  width: fit-content;
}
code {
  display: block;
  padding-top: 4px;
  user-select: all;
}
button:focus-visible,
summary:focus-visible {
  outline: 2px solid $color-primary;
  outline-offset: -2px;
}
</style>
