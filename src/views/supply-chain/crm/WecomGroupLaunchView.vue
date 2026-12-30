<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { toast } from '@/utils/feedback'
import { CircleCheckFilled, CopyDocument, WarningFilled } from '@element-plus/icons-vue'
import { wecomGroups, type GroupLaunchPayload } from '@/api/core/wecom-customers'
import { formatDateTime } from './crm-format'

interface WecomWxSdk {
  config: (opts: {
    beta: boolean
    debug: boolean
    appId: string
    timestamp: number
    nonceStr: string
    signature: string
    jsApiList: string[]
  }) => void
  ready: (cb: () => void) => void
  error: (cb: (res: { errMsg?: string }) => void) => void
  agentConfig: (opts: {
    corpid: string
    agentid: string
    timestamp: number
    nonceStr: string
    signature: string
    jsApiList: string[]
    success: () => void
    fail: (res: { errMsg?: string }) => void
  }) => void
  openEnterpriseChat: (opts: {
    userIds: string
    externalUserIds: string
    groupName: string
    success: (res: { chatId?: string; err_msg?: string }) => void
    fail: (res: { errMsg?: string; err_msg?: string }) => void
  }) => void
}

const route = useRoute()
const token = computed(() => String(route.params.token || ''))

const loading = ref(true)
const sdkReady = ref(false)
const sdkPreparing = ref(false)
const launching = ref(false)
const payload = ref<GroupLaunchPayload | null>(null)
const errorMsg = ref('')
const sdkError = ref('')

const isWecomClient = computed(() => /wxwork/i.test(navigator.userAgent))

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)
    if (existing) {
      if (existing.dataset.loaded === '1') {
        resolve()
        return
      }
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('加载企微 JS-SDK 脚本失败')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.onload = () => {
      script.dataset.loaded = '1'
      resolve()
    }
    script.onerror = () => reject(new Error('加载企微 JS-SDK 脚本失败'))
    document.head.appendChild(script)
  })
}

async function initWecomSdk() {
  if (!isWecomClient.value || !payload.value || payload.value.status === 'CREATED') return
  sdkPreparing.value = true
  sdkError.value = ''
  try {
    await loadScript('https://res.wx.qq.com/open/js/jweixin-1.2.0.js')
    await loadScript('https://open.work.weixin.qq.com/wwopen/js/jwxwork-1.0.0.js')
    const wx = (window as Window & { wx?: WecomWxSdk }).wx
    if (!wx) throw new Error('未检测到企业微信客户端接口')

    const signUrl = window.location.href.split('#')[0] || window.location.origin + '/'
    const cfg = await wecomGroups.launchSignature(token.value, signUrl)

    await new Promise<void>((resolve, reject) => {
      let settled = false
      const done = (err?: Error) => {
        if (settled) return
        settled = true
        if (err) reject(err)
        else resolve()
      }
      wx.ready(() => {
        wx.agentConfig({
          corpid: cfg.corpId,
          agentid: cfg.agentId,
          timestamp: cfg.timestamp,
          nonceStr: cfg.nonceStr,
          signature: cfg.agentSignature,
          jsApiList: ['openEnterpriseChat'],
          success: () => done(),
          fail: (res) => {
            const msg = res?.errMsg || 'agentConfig 鉴权失败'
            if (/invalid url domain|40048|no permission/i.test(msg)) {
              done(new Error('企微应用尚未配置可信域名 scm.wpbsaedu.cn，请联系管理员在企微后台「应用管理 → 网页授权及 JS-SDK」配置后重试'))
            } else {
              done(new Error('企微应用鉴权失败：' + msg))
            }
          },
        })
      })
      wx.error((res) => done(new Error('企微 JS-SDK 校验失败：' + (res?.errMsg || '未知错误'))))
      wx.config({
        beta: true,
        debug: false,
        appId: cfg.corpId,
        timestamp: cfg.timestamp,
        nonceStr: cfg.nonceStr,
        signature: cfg.corpSignature,
        jsApiList: ['openEnterpriseChat'],
      })
    })

    sdkReady.value = true
    // 企微内就绪后自动拉起原生建群窗口，零多余点击
    await openChatNow()
  } catch (e: unknown) {
    sdkError.value = e instanceof Error ? e.message : '初始化企业微信建群能力失败'
  } finally {
    sdkPreparing.value = false
  }
}

async function openChatNow() {
  const wx = (window as Window & { wx?: WecomWxSdk }).wx
  if (!wx || !payload.value) return
  launching.value = true
  sdkError.value = ''
  try {
    await new Promise<void>((resolve, reject) => {
      wx.openEnterpriseChat({
        userIds: payload.value!.memberUserids.join(';'),
        externalUserIds: payload.value!.externalUserids.join(';'),
        groupName: payload.value!.groupName,
        success: async (res) => {
          try {
            payload.value = await wecomGroups.completeLaunch(token.value, res?.chatId)
            toast.success('外部客户群已创建成功')
          } catch {
            // 企微已建群成功，忽略回写网络抖动
          }
          resolve()
        },
        fail: (res) => {
          const msg = res?.errMsg || res?.err_msg || '拉群未完成'
          if (/cancel/i.test(msg)) {
            resolve()
          } else {
            reject(new Error('唤起企微建群失败：' + msg))
          }
        },
      })
    })
  } catch (e: unknown) {
    sdkError.value = e instanceof Error ? e.message : '唤起企微建群失败'
  } finally {
    launching.value = false
  }
}

async function copyCurrentUrl() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    toast.success('已复制链接，请在企业微信聊天中发送给自己或对接销售后点开')
  } catch {
    toast.error('复制失败，请手动复制浏览器地址栏链接')
  }
}

onMounted(async () => {
  loading.value = true
  errorMsg.value = ''
  try {
    payload.value = await wecomGroups.launchDetail(token.value)
    if (isWecomClient.value && payload.value.status !== 'CREATED') {
      await initWecomSdk()
    }
  } catch (e: unknown) {
    errorMsg.value = e instanceof Error ? e.message : '加载拉群任务失败'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <main class="launch-page">
    <section class="launch-card">
      <header class="launch-head">
        <span class="launch-eyebrow">瑞盖供应链 · 企微一键拉群</span>
        <h1>{{ payload?.groupName || '外部客户群建群确认' }}</h1>
      </header>

      <div v-if="loading" class="launch-state">正在加载建群任务…</div>
      <div v-else-if="errorMsg" class="launch-error">
        <el-icon><WarningFilled /></el-icon>
        <p>{{ errorMsg }}</p>
      </div>

      <template v-else-if="payload">
        <div v-if="payload.status === 'CREATED'" class="launch-done">
          <el-icon><CircleCheckFilled /></el-icon>
          <div>
            <strong>外部客户群已创建完成</strong>
            <p v-if="payload.completedAt">完成时间：{{ formatDateTime(payload.completedAt) }}</p>
          </div>
        </div>

        <div class="launch-section">
          <div class="launch-kv">
            <span>客户对接人</span>
            <strong>
              {{ payload.salesName || payload.salesUserid }}
              <small v-if="payload.salesDepartmentName">· {{ payload.salesDepartmentName }}</small>
            </strong>
          </div>
          <div class="launch-kv">
            <span>发起人</span>
            <strong>{{ payload.creatorName || '管理员' }}</strong>
          </div>
          <div class="launch-kv">
            <span>群内内部成员（{{ payload.memberNames.length }} 人）</span>
            <div class="launch-chips">
              <span v-for="n in payload.memberNames" :key="n" class="l-chip is-blue">{{ n }}</span>
            </div>
          </div>
          <div class="launch-kv">
            <span>拉入外部客户（{{ payload.customers.length }} 位）</span>
            <div class="launch-chips">
              <span v-for="c in payload.customers" :key="c.identityId" class="l-chip is-emerald">
                {{ c.name }}
              </span>
            </div>
          </div>
        </div>

        <div v-if="!isWecomClient && payload.status !== 'CREATED'" class="launch-notice">
          <el-icon><WarningFilled /></el-icon>
          <div>
            当前为普通浏览器环境，企业微信原生建群接口<strong>仅支持在企业微信客户端（手机端或电脑端企微）内置页面中唤起</strong>。请复制链接发送给对接销售
            <strong>{{ payload.salesName }}</strong> 在企微内点开。
          </div>
        </div>

        <el-alert
          v-if="sdkError"
          :title="sdkError"
          type="error"
          :closable="false"
          show-icon
        />

        <div class="launch-actions">
          <el-button
            v-if="isWecomClient && payload.status !== 'CREATED'"
            type="primary"
            size="large"
            class="launch-primary-btn"
            :loading="sdkPreparing || launching"
            :disabled="!sdkReady"
            @click="openChatNow"
          >
            {{
              sdkPreparing
                ? '正在连接企业微信…'
                : launching
                  ? '正在拉起建群…'
                  : '一键创建客户群并拉入成员'
            }}
          </el-button>
          <el-button
            v-if="!isWecomClient || sdkError"
            :icon="CopyDocument"
            class="launch-secondary-btn"
            @click="copyCurrentUrl"
          >
            复制当前建群链接
          </el-button>
          <el-button
            v-if="isWecomClient && sdkError"
            type="primary"
            plain
            @click="initWecomSdk"
          >
            重试企微鉴权
          </el-button>
        </div>
      </template>
    </section>
  </main>
</template>

<style scoped lang="scss">
.launch-page {
  min-height: 100vh;
  min-height: 100svh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px 16px;
  background: linear-gradient(180deg, #eff6ff 0%, #f8fafc 45%, #f1f5f9 100%);
}

.launch-card {
  width: min(460px, 100%);
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  padding: 22px 20px;
  box-shadow: 0 12px 36px rgba(15, 23, 42, 0.08);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.launch-head {
  display: flex;
  flex-direction: column;
  gap: 6px;

  h1 {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
    color: #0f172a;
    line-height: 1.35;
  }
}

.launch-eyebrow {
  font-size: 12px;
  font-weight: 600;
  color: #2563eb;
}

.launch-state,
.launch-error {
  padding: 28px 12px;
  text-align: center;
  color: #64748b;
  font-size: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.launch-error {
  color: #b91c1c;
}

.launch-done {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 10px;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  color: #047857;

  strong {
    display: block;
    font-size: 14px;
  }

  p {
    margin: 2px 0 0;
    font-size: 12px;
    opacity: 0.85;
  }
}

.launch-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.launch-kv {
  display: flex;
  flex-direction: column;
  gap: 4px;

  > span {
    font-size: 12px;
    color: #64748b;
  }

  strong {
    font-size: 14px;
    color: #0f172a;

    small {
      font-weight: 400;
      color: #64748b;
    }
  }
}

.launch-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.l-chip {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;

  &.is-blue { background: #eff6ff; color: #1d4ed8; }
  &.is-emerald { background: #ecfdf5; color: #047857; }
}

.launch-notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 11px 12px;
  border-radius: 9px;
  background: #fffbeb;
  border: 1px solid #fde68a;
  color: #92400e;
  font-size: 12.5px;
  line-height: 1.55;
}

.launch-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.launch-primary-btn,
.launch-secondary-btn {
  width: 100%;
  margin-left: 0 !important;
}
</style>
