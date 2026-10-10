// 扩展 vue-router 的 RouteMeta
import 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    title: string
    icon?: string
    hidden?: boolean
    /** Compiled child pages inherit the parent navigation grant and selected menu. */
    navigationPath?: string
    requiresAuth?: boolean
    roles?: string[]
    permission?: string
    applicationCode?: string
    keepAlive?: boolean
    pageKey?: string
  }
}

export type { RouteMeta } from 'vue-router'
