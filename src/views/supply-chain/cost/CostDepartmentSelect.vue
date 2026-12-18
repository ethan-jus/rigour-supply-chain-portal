<template>
  <el-tree-select
    v-model="value"
    :data="tree"
    node-key="name"
    :props="{ label: 'name', children: 'children' }"
    :default-expanded-keys="tree.map(d => d.name)"
    check-strictly
    clearable
    filterable
    value-on-clear=""
    placeholder="归属部门"
    aria-label="归属部门"
  />
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { CostEmployee } from '@/api/core/cost'
const props = defineProps<{ employees: CostEmployee[] }>()
const value = defineModel<string>()
type Node = { name: string; parentId?: number | null; children: Node[] }
// 费用台账的历史归属按名称查询，只用可见员工目录中的父子关系组织选项。
const tree = computed(() => {
  const byId = new Map<number, Node>()
  const nodes = new Map<string, Node>()
  for (const row of props.employees) {
    const name = row.departmentName?.trim()
    if (!name) continue
    const node = nodes.get(name) ?? { name, parentId: row.departmentParentId, children: [] }
    nodes.set(name, node)
    if (row.departmentId) byId.set(row.departmentId, node)
  }
  const roots: Node[] = []
  for (const node of [...nodes.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))) {
    const parent = node.parentId && byId.get(node.parentId)
    if (parent && parent !== node) parent.children.push(node)
    else roots.push(node)
  }
  return roots
})
</script>
