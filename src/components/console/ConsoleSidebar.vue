<template>
  <aside
    ref="navigationElement"
    class="console-navigation"
    :class="{ 'is-collapsed': workspace.collapsed, 'is-auto': autoNavigation }"
    @mouseenter="cancelClose"
    @mouseleave="scheduleClose"
    @focusin="cancelClose"
    @focusout="leaveFocus"
    @keydown.esc="dismissNavigation"
  >
    <nav class="module-rail" aria-label="业务模块">
      <router-link
        v-if="home"
        class="module-rail__logo"
        :to="home.routePath!"
        :aria-label="home.displayName"
        ><img src="@/assets/brand/scdp-logo.png" alt="供应链数字化平台"
      /></router-link>
      <div v-else class="module-rail__logo">
        <img src="@/assets/brand/scdp-logo.png" alt="供应链数字化平台" />
      </div>
      <div class="module-rail__items">
        <template v-for="node in roots" :key="node.id">
          <button
            v-if="node.children.some((child) => child.visible)"
            class="module-link"
            :class="{
              'is-active': activeModule?.id === node.id,
              'module-link--utility': isUtility(node),
            }"
            type="button"
            :title="node.displayName"
            :aria-label="node.displayName"
            :aria-pressed="activeModule?.id === node.id"
            :aria-expanded="selected?.id === node.id && !workspace.collapsed"
            aria-controls="console-secondary-nav"
            :data-module-id="node.id"
            @mouseenter="previewModule(node)"
            @focus="previewModule(node)"
            @click="selectModule(node)"
          >
            <ConsoleNavIcon :icon-key="node.iconKey" /><span>{{ node.displayName }}</span>
          </button>
          <router-link
            v-else-if="node.routePath"
            class="module-link nav-item"
            :class="{
              'is-active': node.routePath === route.path,
              'module-link--utility': isUtility(node),
            }"
            :to="node.routePath"
            :title="node.displayName"
            :data-module-id="node.id"
            @mouseenter="previewModule(node)"
            @focus="previewModule(node)"
            @click="selectModule(node)"
          >
            <ConsoleNavIcon :icon-key="node.iconKey" /><span>{{ node.displayName }}</span>
          </router-link>
        </template>
      </div>
      <button
        v-if="!autoNavigation && workspace.collapsed"
        class="module-rail__expand"
        type="button"
        aria-label="展开二级菜单"
        aria-controls="console-secondary-nav"
        aria-expanded="false"
        title="展开二级菜单"
        @click="workspace.collapsed = false"
      >
        <Expand />
      </button>
    </nav>
    <section
      v-show="!workspace.collapsed"
      id="console-secondary-nav"
      class="secondary-nav"
    >
      <div class="secondary-nav__brand">供应链数字化平台</div>
      <header class="secondary-nav__heading">
        <strong>{{
          selected?.displayName || '应用菜单'
        }}</strong
        ><button
          type="button"
          aria-label="收起二级菜单"
          title="收起二级菜单"
          aria-controls="console-secondary-nav"
          :aria-expanded="!workspace.collapsed"
          @click="workspace.collapsed = true"
        >
          <Fold />
        </button>
      </header>
      <div class="secondary-nav__body" @click.left.exact="selectPage">
        <template v-if="isHome">
          <router-link v-if="home" :to="home.routePath!" :class="['secondary-link', { 'is-active': route.path === home.routePath }]"
            ><ConsoleNavIcon v-if="home.iconKey" :icon-key="home.iconKey" /><span>{{ home.displayName }}</span></router-link
          >
          <section v-if="shortcuts.length" class="secondary-group">
            <h2>常用业务</h2>
            <router-link
              v-for="entry in shortcuts"
              :key="entry.path"
              class="secondary-link"
              :to="entry.path"
              ><ConsoleNavIcon :icon-key="entry.iconKey" /><span>{{
                entry.name
              }}</span></router-link
            >
          </section>
          <section v-if="analysis.length" class="secondary-group">
            <h2>数据看板</h2>
            <router-link
              v-for="entry in analysis"
              :key="entry.path"
              class="secondary-link"
              :to="entry.path"
              ><ConsoleNavIcon :icon-key="entry.iconKey" /><span>{{
                entry.name
              }}</span></router-link
            >
          </section>
          <section v-if="recent.length" class="secondary-group secondary-group--recent">
            <h2>最近访问</h2>
            <router-link
              v-for="entry in recent"
              :key="entry.path"
              class="secondary-link"
              :to="entry.path"
              ><ConsoleNavIcon :icon-key="entry.iconKey" /><span>{{
                entry.name
              }}</span></router-link
            >
          </section>
        </template>
        <template v-else>
          <section v-for="group in groups" :key="group.id" class="secondary-group">
            <h2>{{ group.name }}</h2>
            <router-link v-for="item in group.links" :key="item.id"
              :to="item.path" class="secondary-link" :class="{ 'is-active': item.paths.includes(route.path) }"
              :aria-current="item.paths.includes(route.path) ? 'page' : undefined">
              <ConsoleNavIcon v-if="item.iconKey" :icon-key="item.iconKey" />
              <span>{{ item.label }}</span>
            </router-link>
          </section>
        </template>
        <p v-if="!roots.length" class="secondary-nav__empty">暂无可用菜单</p>
      </div>
    </section>
  </aside>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Fold, Expand } from '@element-plus/icons-vue'
import type { NavigationNode } from '@/types/management'
import {
  consoleEntries,
  homeAnalysisPaths,
  homeShortcutPaths,
  selectEntries,
} from '@/utils/console-navigation'
import { useConsoleWorkspace } from '@/stores/console-workspace'
import { groupedNavigation } from '@/utils/navigation-groups'
import ConsoleNavIcon from './ConsoleNavIcon.vue'
const props = defineProps<{ nodes: NavigationNode[] }>()
const route = useRoute()
const workspace = useConsoleWorkspace()
const selectedId = ref('')
const navigationElement = ref<HTMLElement>()
const autoNavigation = computed(() => workspace.navigationMode === 'auto')
const compactViewport = window.matchMedia?.('(max-width: 1100px)')
let closeTimer: ReturnType<typeof setTimeout> | undefined
function cancelClose() {
  clearTimeout(closeTimer)
  closeTimer = undefined
}
function scheduleClose() {
  cancelClose()
  if (autoNavigation.value)
    closeTimer = setTimeout(() => {
      workspace.collapsed = true
    }, 200)
}
function previewModule(node: NavigationNode) {
  if (autoNavigation.value) selectModule(node)
}
function leaveFocus(event: FocusEvent) {
  if (!navigationElement.value?.contains(event.relatedTarget as Node | null)) scheduleClose()
}
function dismissNavigation(event: KeyboardEvent) {
  if (!autoNavigation.value) return
  event.stopPropagation()
  cancelClose()
  const trigger = Array.from(
    navigationElement.value?.querySelectorAll<HTMLElement>('[data-module-id]') || [],
  ).find((element) => element.dataset.moduleId === selectedId.value)
  trigger?.focus()
  workspace.collapsed = true
}
function closeOutside(event: PointerEvent) {
  if (autoNavigation.value && !navigationElement.value?.contains(event.target as Node)) {
    cancelClose()
    workspace.collapsed = true
  }
}
watch(autoNavigation, cancelClose)
const roots = computed(() =>
  props.nodes
    .filter((node) => node.visible && (node.routePath || consoleEntries(node.children).length)),
)
const entries = computed(() => consoleEntries(props.nodes))
const home = computed(() =>
  props.nodes.find((node) => node.visible && node.routePath === '/supply-chain'),
)
const activeModule = computed(() =>
  roots.value.find(
    (node) =>
      node.routePath === route.path ||
      consoleEntries(node.children).some((entry) => entry.path === route.path),
  ),
)
const selected = computed(() => roots.value.find((node) => node.id === selectedId.value))
const isHome = computed(() => selected.value?.routePath === '/supply-chain')
const secondaryNodes = computed(() =>
  selected.value?.children.length
    ? selected.value.children
    : roots.value.filter((node) => node.routePath !== '/supply-chain'),
)
const groups = computed(() => groupedNavigation(secondaryNodes.value, selected.value?.displayName || '工作台'))
const shortcuts = computed(() => selectEntries(entries.value, homeShortcutPaths))
const analysis = computed(() => selectEntries(entries.value, homeAnalysisPaths))
const recent = computed(() =>
  selectEntries(
    entries.value,
    workspace.recent.map((item) => item.path),
  ).slice(0, 3),
)
function isUtility(node: NavigationNode) {
  return /supply\.(integration|setting)\./.test(node.routeKey)
}
function selectModule(node: NavigationNode) {
  cancelClose()
  selectedId.value = node.id
  workspace.collapsed = false
}
function collapseAfterNavigation() {
  if (autoNavigation.value || compactViewport?.matches) {
    cancelClose()
    workspace.collapsed = true
  }
}
function selectPage(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest('a[href]')) collapseAfterNavigation()
}
watch(
  [() => route.path, roots],
  ([path], previous) => {
    // 在线授权刷新会替换菜单对象；路径没变且所选模块仍获授权时，
    // 保留用户正在浏览的模块，避免二级菜单突然跳回当前业务页。
    if (path === previous?.[0] && roots.value.some((node) => node.id === selectedId.value)) return
    selectedId.value = activeModule.value?.id || roots.value[0]?.id || ''
  },
  { immediate: true },
)
watch(() => route.path, collapseAfterNavigation, { immediate: true })
watch(
  () => workspace.collapsed,
  (collapsed) => {
    if (collapsed) selectedId.value = activeModule.value?.id || roots.value[0]?.id || ''
  },
)
function collapseForViewport() {
  if (compactViewport?.matches) workspace.collapsed = true
}
onMounted(() => {
  compactViewport?.addEventListener('change', collapseForViewport)
  document.addEventListener('pointerdown', closeOutside)
})
onBeforeUnmount(() => {
  cancelClose()
  compactViewport?.removeEventListener('change', collapseForViewport)
  document.removeEventListener('pointerdown', closeOutside)
})
</script>
<style scoped lang="scss">
@use '@/assets/styles/variables' as *;

.console-navigation {
  display: grid;
  grid-template-columns: $sidebar-collapsed-width ($sidebar-width - $sidebar-collapsed-width);
  min-height: 0;
  height: 100dvh;
}
.console-navigation.is-collapsed,
.console-navigation.is-auto {
  grid-template-columns: $sidebar-collapsed-width;
}
.console-navigation.is-auto .secondary-nav {
  position: fixed;
  top: $topbar-height;
  bottom: 0;
  left: $sidebar-collapsed-width;
  width: $sidebar-width - $sidebar-collapsed-width;
  z-index: 25;
  box-shadow: 8px 0 24px #17304a22;
}
.console-navigation.is-auto .secondary-nav__brand {
  display: none;
}
.module-rail {
  background: #152a40;
  display: flex;
  flex-direction: column;
  min-height: 0;
  color: #e7edf7;
}
.module-rail__logo {
  display: grid;
  place-items: center;
  height: $topbar-height;
  flex-shrink: 0;
}
.module-rail__logo img {
  width: 34px;
  height: 34px;
  object-fit: contain;
}
.module-rail__items {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  padding: 8px 0;
}
.module-link {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 5px;
  min-height: 60px;
  padding: 6px 4px;
  flex-shrink: 0;
  border: 0;
  border-left: 3px solid transparent;
  border-radius: 0 6px 6px 0;
  text-decoration: none;
  background: transparent;
  color: #edf3fc;
  cursor: pointer;
  font: inherit;
  font-size: var(--app-menu-font-size);
  line-height: 1.3;
  text-align: center;
  overflow-wrap: anywhere;
}
.module-link :deep(.nav-icon) {
  width: 23px;
  height: 23px;
}
.module-link:hover {
  background: #213e5b;
}
.module-link.is-active {
  border-left-color: #2d81ff;
  background: #214e87;
  color: white;
}
.module-link--utility {
  margin-top: auto;
}
.module-link--utility ~ .module-link--utility {
  margin-top: 0;
}
.module-rail__expand {
  display: grid;
  place-items: center;
  padding: 14px;
  border: 0;
  background: transparent;
  color: white;
  cursor: pointer;
}
.module-rail__expand svg {
  width: 22px;
  height: 22px;
}
.secondary-nav {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: $color-bg-white;
  border-right: 1px solid $color-border-base;
  color: $color-text-regular;
}
.secondary-nav__brand {
  height: $topbar-height;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 0 12px;
  font-size: 16px;
  font-weight: 600;
  white-space: nowrap;
  color: $color-text-primary;
  border-bottom: 1px solid $color-border-light;
}
.secondary-nav__heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 8px 8px 12px;
  gap: 6px;
  font-size: 16px;
}
.secondary-nav__heading strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.secondary-nav__heading button {
  display: flex;
  flex-shrink: 0;
  border: 0;
  padding: 7px;
  background: none;
  color: $color-text-secondary;
  border-radius: $border-radius-sm;
  cursor: pointer;
}
.secondary-nav__heading button:hover {
  background: $color-bg-muted;
}
.secondary-nav__heading svg {
  width: 18px;
  height: 18px;
}
.secondary-nav__body {
  padding: 0 6px 12px;
  flex: 1;
  overflow: auto;
  scrollbar-width: thin;
  display: flex;
  flex-direction: column;
}
.secondary-link {
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 36px;
  padding: 6px 8px;
  border-left: 3px solid transparent;
  border-radius: 6px;
  text-decoration: none;
  color: $color-text-regular;
  font-size: var(--app-menu-font-size);
}
.secondary-link span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.secondary-link.is-active,
.secondary-link.router-link-exact-active {
  color: $color-primary;
  background: rgba($color-primary, 0.08);
  border-left-color: $color-primary;
  font-weight: 600;
}
.secondary-link:not(.is-active):not(.router-link-exact-active):hover {
  background: $color-bg-muted;
}
.secondary-group {
  padding: 12px 0 8px;
  margin-top: 4px;
  border-bottom: 1px solid $color-border-light;
}
.secondary-group h2 {
  margin: 0 10px 6px;
  font-size: 12px;
  font-weight: 500;
  color: $color-text-secondary;
}
.secondary-group--recent {
  margin-top: auto;
}
.secondary-nav__empty {
  font-size: var(--app-menu-font-size);
  padding: 14px;
  color: $color-text-secondary;
}
button:focus-visible,
a:focus-visible {
  outline: 2px solid $color-primary;
  outline-offset: -2px;
}
@media (max-height: 800px) {
  .module-rail__items {
    gap: 2px;
    padding-top: 6px;
  }
  .module-link {
    min-height: 52px;
    gap: 5px;
  }
  .secondary-group {
    padding-top: 12px;
  }
}
@media (max-width: 1100px) {
  .secondary-nav {
    position: fixed;
    top: 0;
    left: $sidebar-collapsed-width;
    bottom: 0;
    width: $sidebar-width - $sidebar-collapsed-width;
    z-index: 25;
    box-shadow: 8px 0 24px #17304a22;
  }
  .console-navigation,
  .console-navigation.is-collapsed {
    grid-template-columns: $sidebar-collapsed-width;
  }
  .module-rail {
    width: $sidebar-collapsed-width;
  }
}
</style>
