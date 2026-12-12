<template>
  <div class="supply-page supply-page--overview">
    <ConsoleDashboard />
  </div>
</template>

<script setup lang="ts">
import ConsoleDashboard from '@/components/console/ConsoleDashboard.vue'
</script>

<style scoped lang="scss">
.supply-page--overview {
  width: 100%;
  min-height: 100%;
  height: auto;
  padding: 0;
  background: #f1f5f9;
}
</style>
