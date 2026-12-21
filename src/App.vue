<template>
  <el-config-provider :locale="zhCn">
    <router-view />
    <FeedbackHost />
  </el-config-provider>
</template>

<script setup lang="ts">
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import FeedbackHost from '@/components/FeedbackHost.vue'
</script>

<style lang="scss">
@use '@/assets/styles/index';
</style>
