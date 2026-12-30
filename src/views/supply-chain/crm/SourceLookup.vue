<template>
  <el-button @click="open = true">按旧编码查店</el-button>
  <el-dialog v-model="open" title="西安 · 按旧编码查店" width="min(560px, 94vw)" append-to-body destroy-on-close
    @closed="clear">
    <el-form label-position="top" @submit.prevent="search">
      <el-radio-group v-model="kind" aria-label="查询依据" @change="clear">
        <el-radio-button value="customerCode">原系统客户编码</el-radio-button>
        <el-radio-button value="sourceCode">订货宝编号</el-radio-button>
      </el-radio-group>
      <el-form-item :label="kind === 'customerCode' ? '现用编码或有权查看的订单历史编码' : '订货宝客户编号'" class="input-line">
        <el-input v-model="code" clearable :maxlength="kind === 'customerCode' ? 50 : 191"
          placeholder="请输入完整编码" @input="resetResult">
          <template #append><el-button native-type="submit" :disabled="!code.trim()" :loading="busy">查询</el-button></template>
        </el-input>
      </el-form-item>
    </el-form>
    <el-alert v-if="failed" type="warning" title="暂时无法查询，请核对权限后重试" :closable="false" />
    <template v-else-if="results">
      <el-empty v-if="!results.length" description="当前范围内没有已核准的对应门店" :image-size="64" />
      <template v-else>
        <p>该编码对应多家门店，请按地址选择。</p>
        <button v-for="store in results" :key="store.storeId" class="target" type="button" @click="select(store.storeId)">
          <strong>{{ store.name }}</strong> · {{ store.storeId }}<br />{{ store.address }}
        </button>
      </template>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { sourceLinks, type StoreTarget } from '@/api/core/crm-source-link'
const emit = defineEmits<{ select: [id: string] }>()
const kind = ref<'customerCode' | 'sourceCode'>('customerCode')
const code = ref(''), open = ref(false), busy = ref(false), failed = ref(false)
const results = ref<StoreTarget[] | null>(null)
let sequence = 0
function resetResult() {
  sequence++
  results.value = null
  busy.value = failed.value = false
}
function clear() { resetResult(); code.value = '' }
function select(id: string) {
  open.value = false
  clear()
  emit('select', id)
}
async function search() {
  if (busy.value || !code.value.trim()) return
  resetResult()
  const request = sequence
  busy.value = true
  try {
    const value = code.value.trim()
    const list = await sourceLinks.lookup(kind.value === 'customerCode' ? { customerCode: value } : { sourceCode: value })
    if (request !== sequence || !open.value) return
    const targets = [...new Map(list.map(store => [store.storeId, store])).values()]
    if (targets.length === 1) select(targets[0]!.storeId)
    else results.value = targets
  } catch {
    if (request === sequence) failed.value = true
  } finally {
    if (request === sequence) busy.value = false
  }
}
onBeforeUnmount(clear)
</script>

<style scoped>
.input-line { margin: 18px 0 4px; }
.target { display: block; width: 100%; text-align: left; padding: 10px; line-height: 1.7; color: inherit;
  background: transparent; border: none; border-bottom: 1px solid var(--el-border-color-lighter); cursor: pointer; }
.target:hover, .target:focus-visible { background: var(--el-fill-color-light); }
.target strong { color: var(--el-color-primary); }
</style>
