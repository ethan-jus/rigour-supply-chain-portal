<template>
  <el-tree-select
    v-model="selected"
    :data="tree"
    :props="{ label: 'name', children: 'children' }"
    node-key="id"
    check-strictly
    :render-after-expand="false"
    :default-expanded-keys="tree.map((node) => node.id)"
    clearable
    filterable
    placeholder="全部部门"
    aria-label="部门"
    popper-class="order-register-tree-popper"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ReportDepartment } from '@/api/core/sales-fieldwork-report'

const props = defineProps<{ departments: ReportDepartment[] }>()
const selected = defineModel<string>()
type Node = ReportDepartment & { children: Node[] }

const tree = computed(() => {
  const nodes = new Map(
    props.departments.map((row) => [row.id, { ...row, children: [] as Node[] }]),
  )
  const roots: Node[] = []
  for (const row of nodes.values()) {
    const parent = row.parentId ? nodes.get(row.parentId) : undefined
    if (parent) parent.children.push(row)
    else roots.push(row)
  }
  return roots
})
</script>
