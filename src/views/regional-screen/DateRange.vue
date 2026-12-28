<template>
  <dialog
    ref="dialog"
    class="date-dialog"
    aria-labelledby="choose-title"
    @cancel.prevent="emit('cancel')"
    @click.self="emit('cancel')"
    @keydown.stop="navigate"
  >
    <form class="date-modal" @submit.prevent="apply">
      <div class="modal-header">
        <h2 id="choose-title" class="modal-title">选择统计区间</h2>
        <span class="modal-sub" aria-hidden="true">CUSTOM RANGE</span>
      </div>
      <div class="date-pair date-cards">
        <template v-for="(label, key, idx) in labels" :key="key">
          <svg
            v-if="idx === 1"
            class="date-arrow"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M4 12h16M14 6l6 6-6 6" />
          </svg>
          <section class="date-card" role="group" :aria-label="label">
            <div class="date-card-label">{{ label }}</div>
            <div class="digits">
              <div v-for="(item, i) in parts" :key="item" class="digit" :class="{ year: i === 0 }">
                <button
                  type="button"
                  class="digit-step"
                  :aria-label="label + '增加' + item"
                  @click="step(key, i, 1)"
                >
                  <ArrowUp />
                </button>
                <input
                  v-model="values[key][i]"
                  :aria-label="label + item"
                  :maxlength="i === 0 ? 4 : 2"
                  inputmode="numeric"
                  @focus="($event.target as HTMLInputElement).select()"
                  @keydown.up.prevent="step(key, i, 1)"
                  @keydown.down.prevent="step(key, i, -1)"
                />
                <button
                  type="button"
                  class="digit-step"
                  :aria-label="label + '减少' + item"
                  @click="step(key, i, -1)"
                >
                  <ArrowDown />
                </button>
                <span class="digit-unit" aria-hidden="true">{{ item }}</span>
              </div>
            </div>
          </section>
        </template>
      </div>
      <p class="modal-hint" :class="{ error: !!error }" role="status">
        {{ error || '可直接输入日期，或使用方向键 / 上下按钮调整年月日' }}
      </p>
      <footer class="modal-footer">
        <button type="button" class="btn-ghost" @click="emit('cancel')">取消</button>
        <button type="submit" class="btn-primary" :disabled="!!error">应用日期</button>
      </footer>
    </form>
  </dialog>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { ArrowDown, ArrowUp } from '@element-plus/icons-vue'
import { today, type WindowDates } from './screen'

const props = defineProps<{ dates: WindowDates }>()
const emit = defineEmits<{ apply: [value: WindowDates]; cancel: [] }>()
const dialog = ref<HTMLDialogElement>()
const labels: Record<keyof WindowDates, string> = { from: '开始日期', to: '结束日期' }
const parts = ['年', '月', '日']
const values = reactive({ from: props.dates.from.split('-'), to: props.dates.to.split('-') })

function parse(fields: string[]) {
  if (!/^\d{4}$/.test(fields[0]) || !fields.slice(1).every((s) => /^\d{1,2}$/.test(s))) return ''
  const raw = fields.map((f) => f.padStart(2, '0')).join('-')
  if (!Number.isFinite(Date.parse(raw)) || new Date(raw).toISOString().slice(0, 10) !== raw)
    return ''
  return raw
}

const range = computed(() => ({ from: parse(values.from), to: parse(values.to) }))
const error = computed(() => {
  const { from, to } = range.value
  if (!from || !to) return '请输入有效的年月日'
  if (from > to) return '开始日期不能晚于结束日期'
  if (to > today()) return '结束日期不能晚于今天'
  return ''
})

function step(key: keyof WindowDates, i: number, by: number) {
  const [year, month, day] = values[key].map(Number)
  const date = new Date(Date.UTC(year, month - 1, 1))
  if (i === 0) date.setUTCFullYear(year + by)
  if (i === 1) date.setUTCMonth(month - 1 + by)
  const limit = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(i === 2 ? day + by : Math.min(limit, day))
  if (
    Number.isFinite(date.getTime()) &&
    date.getUTCFullYear() > 999 &&
    date.getUTCFullYear() < 10000
  )
    values[key] = date.toISOString().slice(0, 10).split('-')
}

function navigate(e: KeyboardEvent) {
  if (e.key === 'Backspace' && !(e.target instanceof HTMLInputElement)) {
    emit('cancel')
    return
  }
  if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key) || e.defaultPrevented)
    return
  const fields = Array.from(
    dialog.value!.querySelectorAll<HTMLElement>('input, footer button:enabled'),
  )
  const index = fields.indexOf(document.activeElement as HTMLElement)
  e.preventDefault()
  fields[
    (index + fields.length + (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1)) % fields.length
  ].focus()
}

function apply() {
  if (!error.value) emit('apply', range.value)
}

onMounted(() => {
  dialog.value!.showModal()
  dialog.value!.querySelector('input')?.focus()
})
</script>
