<script setup lang="ts">
import { computed } from 'vue'
import { useNavigationStore } from '@/stores/navigation'
import { useSupplyAuthorizationStore } from '@/stores/supply-authorization'
import { visiblePage } from './store-navigation'

defineProps<{ resource: 'CRM_CUSTOMERS_PROFILES' | 'CRM_CUSTOMERS_SHIPPING_ADDRESSES' }>()
const menu = useNavigationStore()
const access = useSupplyAuthorizationStore()
const destinations = computed(() => ([
  ['客户管理', 'people.directory', 'people/directory', 'crm:person:read'],
  ['门店管理', 'stores.library', 'stores/library', 'crm:store:library-read'],
] as const).map(([label, key, suffix, action]) => {
  const path = '/supply-chain/crm/' + suffix
  const page = visiblePage(menu.getNavigation('SUPPLY_CHAIN'), 'supply.crm.' + key, path)
  return { label: page?.displayName || label, path, allowed: page && access.context?.mode === 'ACTIVE' && access.can(action) }
}))
</script>

<template>
  <strong>过渡入口 · 交易和历史凭据仍在此查</strong>
  <p v-if="resource === 'CRM_CUSTOMERS_PROFILES'">外部编号暂在此核对，后续请到门店详情的来源信息查看。</p>
  <p v-else>履约迁移完成前，收货地址仍在此维护和查询。收货地址与门店经营地址分开记录。</p>
  <span v-for="(target, i) in destinations" :key="target.path">
    {{ i === 0 ? '查联系人请到' : '，查门店请到' }}
    <router-link v-if="target.allowed" :to="target.path">{{ target.label }}</router-link>
    <template v-else>{{ target.label }}</template>
  </span>。
</template>
