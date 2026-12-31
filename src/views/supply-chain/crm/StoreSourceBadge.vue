<template>
  <span class="store-origin" role="img" :aria-label="label" :title="label">
    <img v-if="logo" :src="logo" width="18" height="18" alt="" />
    <el-icon v-else :size="16" aria-hidden="true">
      <EditPen v-if="source === 'MANUAL'" />
      <FolderOpened v-else />
    </el-icon>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { EditPen, FolderOpened } from '@element-plus/icons-vue'
// 官方站点图标，随门户打包，门店列表无需访问外部地图服务。
// https://a.amap.com/pc/static/favicon.ico 和 https://map.tianditu.gov.cn/logo192.png
import amap from '@/assets/store-source/amap.png'
import tianditu from '@/assets/store-source/tianditu.png'

const props = defineProps<{ source?: string | null; candidate?: boolean }>()
const logo = computed(() => props.source === 'AMAP' ? amap : props.source === 'TIANDITU' ? tianditu : null)
const names: Record<string, string> = {
  AMAP: '高德地图', TIANDITU: '天地图', MANUAL: '手动新增', IMPORT: '批量导入',
}
const label = computed(() => (props.candidate ? '搜索来源 · ' : '建档来源 · ') +
  (names[props.source ?? ''] ?? '历史档案未记录来源'))
</script>

<style scoped>
.store-origin {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  vertical-align: middle;
  color: var(--el-text-color-secondary);
}
.store-origin img { object-fit: contain; }
</style>
