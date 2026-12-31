<template>
  <div class="located-record-filter" role="group" :aria-label="label" :title="title">
    <el-icon><Location /></el-icon>
    <span>{{ name || fallback }}</span>
    <button type="button" class="return-to-list" :aria-label="`清除${label}定位`" @click="$emit('clear')">
      {{ clearText }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Location } from '@element-plus/icons-vue'

// 名称只取自当前授权结果。编号用于精确查询，不能当成名称提交模糊搜索。
const props = withDefaults(defineProps<{
  label: string
  name?: string | null
  recordId?: string
  clearText?: string
}>(), { clearText: '返回列表' })
defineEmits<{ clear: [] }>()
const fallback = computed(() => props.recordId ? props.label + ' ' + props.recordId : '已定位' + props.label)
const title = computed(() => [props.name, props.recordId].filter(Boolean).join(' · ') || props.label)
</script>

<style scoped>
.located-record-filter {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: var(--el-component-size, 32px);
  min-width: 0;
  max-width: 100%;
  padding: 0 10px;
  color: var(--el-color-primary);
  font-size: var(--app-font-size-base);
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: var(--el-border-radius-base);
}
.located-record-filter span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}
.return-to-list {
  flex: none;
  padding: 0;
  color: inherit;
  font: inherit;
  line-height: 24px;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.return-to-list:hover,
.return-to-list:focus-visible { text-decoration: underline; }
</style>
