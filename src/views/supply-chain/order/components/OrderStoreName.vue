<template>
  <div v-if="store?.storeId" class="unified-order-store">
    <router-link v-if="can('crm:store:library-read')" :to="{
      path: '/supply-chain/crm/stores/library', query: { storeId: store.storeId }
    }" @click.stop>{{ store.storeName || original || '查看门店' }}</router-link>
    <strong v-else>{{ store.storeName || original || '已关联门店' }}</strong>
    <small>门店编号 {{ store.storeId }}</small>
  </div>
  <strong v-else class="order-party-name">{{ original || '-' }}</strong>
</template>

<script setup lang="ts">
import { useSupplyPermissions } from '@/composables/useSupplyPermissions'
import type { OrderStoreTarget } from '@/api/core/order-register'

defineProps<{ store?: OrderStoreTarget; original?: string | null }>()
const { can } = useSupplyPermissions()
</script>

<style scoped>
.unified-order-store { display: flex; flex-direction: column; align-items: flex-start; line-height: 1.5; }
.unified-order-store a { color: var(--el-color-primary); font-weight: 600; text-decoration: none; }
.unified-order-store a:hover { text-decoration: underline; }
.unified-order-store small { color: var(--el-text-color-secondary); font-size: 12px; font-variant-numeric: tabular-nums; user-select: all; }
</style>
