<script setup lang="ts">
import MatchCorrections from './MatchCorrections.vue'
import ReviewCards from './ReviewCards.vue'
import PersonLink from './PersonLink.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { errorMessage } from '@/api/core/error'
import { randomId } from '@/utils/random-id'
import { toast } from '@/utils/feedback'
import {
  crmStoreContactsApi as api,
  type ContactView,
  type StoreContact,
  type ContactMethod,
} from '@/api/core/crm-store-contacts'
import { crmStoreApi, type StoreRow } from '@/api/core/crm-store'
import { crmWecomApi } from '@/api/core/crm-wecom'
import wecomLogo from '@/assets/images/wecom-official.png'
import { auditActorLabel } from '@/utils/audit-actor'

import type { ContactRole } from '@/api/core/crm-store-contacts'
import { getEffectiveBizDict } from '@/api/core/business-settings'

import WecomIdentity from './WecomIdentity.vue'
import { stateLabel, useWecomStatus } from './wecom-status'
const props = defineProps<{ storeId: string; view: ContactView; editable: boolean; multiRole?: boolean; employeeBound?: boolean; jumpPerson?: boolean; jumpIdentity?: boolean }>()
const emit = defineEmits<{
  person: [id: string]
  identity: [id: string, until: number]
}>()
const contacts = ref<StoreContact[]>([]),
  loading = ref(false),
  busy = ref(false),
  error = ref('')
const mode = ref(''),
  current = ref<StoreContact | null>(null),
  method = ref<ContactMethod | null>(null)
const name = ref(''),
  phone = ref(''),
  wechat = ref(''),
  reason = ref('')
const primary = ref(false),
  status = ref('ACTIVE'),
  methodType = ref('PHONE'),
  value = ref('')
const methodStatus = ref('VERIFIED'),
  verification = ref('PHONE_CALL')
const sourceKeyword = ref(''),
  sourceStores = ref<StoreRow[]>([]),
  sourceId = ref('')
const sourceContacts = ref<StoreContact[]>([]),
  sourceContactId = ref('')
const history = ref<Awaited<ReturnType<typeof api.changes>>>([])
const requests = new Map<string, string>()
const wecomCount = ref<number | null>(null)
const filter = ref('all')
const activeContacts = computed(() => contacts.value.filter(p => p.status === 'ACTIVE'))
const { states, failed, lease } = useWecomStatus(() => ({
  storeId: props.storeId, view: props.view, keys: activeContacts.value.map(p => p.id),
}))
const wecomContacts = computed(() => activeContacts.value.filter(p =>
  states.value.size ? ['SELF', 'COLLEAGUE'].includes(states.value.get(p.id)?.status ?? '') :
    p.wecomRelations.some(r => r.status === 'ACTIVE')))
const visibleCount = computed(() => states.value.size ?
  failed.value || states.value.size !== activeContacts.value.length ? null : wecomContacts.value.length : wecomCount.value)
const phoneContacts = computed(() => activeContacts.value.filter(p => p.methods.some(m => m.type === 'PHONE' && m.status !== 'INVALID')))
const visibleContacts = computed(() => filter.value === 'wecom' ? wecomContacts.value : filter.value === 'phone' ? phoneContacts.value : contacts.value)
let generation = 0
let request: AbortController | undefined

function command(body: object) {
  const key = JSON.stringify([props.storeId, mode.value, current.value?.id, method.value?.id, body])
  if (!requests.has(key)) requests.set(key, randomId())
  return { ...body, requestId: requests.get(key)! }
}
async function load() {
  request?.abort()
  request = new AbortController()
  const version = ++generation
  loading.value = true
  error.value = ''
  contacts.value = []
  wecomCount.value = null
  try {
    const [result, summary] = await Promise.all([api.list(props.storeId, props.view, request.signal), crmWecomApi.storeSummary(props.storeId, props.view, request.signal)])
    if (version === generation) { contacts.value = result; wecomCount.value = summary.wecomContacts }
  } catch (e) {
    if (version === generation) error.value = errorMessage(e, '操作失败，请重试')
  } finally {
    if (version === generation) loading.value = false
  }
}
const roleOptions = ref<ContactRole[]>([])
const selectedNames = ref<string[]>([])
const customRole = ref('')
const preserveRoles = computed(() => !props.multiRole && (current.value?.roles?.length ?? 0) > 1)
const roleLocked = computed(() => busy.value || status.value === 'LEFT' || preserveRoles.value)
function toggleRole(name: string) {
  if (roleLocked.value) return
  selectedNames.value = selectedNames.value.includes(name)
    ? selectedNames.value.filter(value => value !== name)
    : props.multiRole ? [...selectedNames.value, name] : [name]
}
function addCustom() {
  const name = customRole.value.trim()
  if (name && !selectedNames.value.includes(name)) toggleRole(name)
  customRole.value = ''
}
function contactRoles(person: StoreContact): ContactRole[] {
  return person.roles?.length ? person.roles : [{ name: person.role }]
}
function roleText(person: StoreContact) {
  return contactRoles(person).map(item => item.name).join(' · ')
}
let roleRequest = 0
async function loadRoles() {
  const request = ++roleRequest
  roleOptions.value = []
  try {
    const data = await getEffectiveBizDict('STORE_CONTACT_ROLE')
    if (request === roleRequest) roleOptions.value = data.items
      .filter(item => item.enabled !== false && !item.canonicalItemCode)
      .map(item => ({code: 'D_' + item.dictionaryItemCode.toUpperCase(), name: item.dictionaryItemName}))
  } catch {
    // Keep historical values editable when the dictionary is unavailable.
  }
}
function changeRoleStatus() {
  const person = current.value
  if (!person) return
  // Do not silently restore a former employee's secondary duties.
  selectedNames.value = status.value === 'ACTIVE' && person.status === 'LEFT'
    && !preserveRoles.value ? [] : contactRoles(person).map(item => item.name)
  customRole.value = ''
}
function selectedRoles() {
  const old = current.value ? contactRoles(current.value) : []
  if (status.value === 'LEFT') return old
  const names = [...new Set(selectedNames.value.map(value => value.trim()).filter(Boolean))]
  return names.map(name => old.find(item => item.name === name) ??
    roleOptions.value.find(item => item.name === name) ?? {name})
}
function open(
  next: string,
  contact: StoreContact | null = null,
  channel: ContactMethod | null = null,
) {
  mode.value = next
  current.value = contact
  method.value = channel
  name.value = contact?.name ?? ''
  customRole.value = ''
  selectedNames.value = contact ? contactRoles(contact).map(item => item.name) : []
  if (['create','edit','link'].includes(next)) void loadRoles()
  primary.value = contact?.primary ?? false
  status.value = contact?.status ?? 'ACTIVE'
  phone.value = ''
  email.value = ''
  wechat.value = ''
  reason.value = ''
  value.value = ''
  methodType.value = 'PHONE'
  methodStatus.value = channel?.type === 'EMAIL' ? (channel.status === 'INVALID' ? 'PENDING' : 'INVALID') : 'VERIFIED'
  verification.value = 'PHONE_CALL'
  sourceKeyword.value = ''
  sourceId.value = ''
  sourceContactId.value = ''
  sourceContacts.value = []
  sourceStores.value = []
  history.value = []
}
const email = ref('')
function emailError(raw: string): string {
  const text = raw.trim()
  if (text.length > 200) return '邮箱不能超过200字符'
  const [local, domain, ...extra] = text.split('@')
  if (!local || local.length > 64 || !domain || extra.length ||
    Array.from(raw).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) ||
    !/^[a-zA-Z0-9_+%-]+(?:[.][a-zA-Z0-9_+%-]+)*$/.test(local) ||
    !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:[.][a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(domain))
    return '请填写单个有效的英文邮箱，如 name+tag@example.com'
  return ''
}
async function save() {
  if (busy.value) return
  addCustom()
  const roles = selectedRoles()
  if (
    ['create', 'edit', 'link'].includes(mode.value) &&
    (!roles.length || roles.some(item => item.name.length > 50) || (mode.value !== 'link' && !name.value.trim()))
  ) {
    toast.warning('请填写姓名或称呼，并添加至少一个不超过50字的角色')
    return
  }
  if (mode.value === 'verify' && method.value?.type !== 'PHONE' &&
      (method.value?.type !== 'EMAIL' || methodStatus.value === 'VERIFIED')) return
  const emailIssue = mode.value === 'create' && email.value.trim() ? emailError(email.value)
    : mode.value === 'method' && methodType.value === 'EMAIL' ? emailError(value.value) : ''
  if (emailIssue) {
    toast.warning(emailIssue)
    return
  }
  if (mode.value !== 'create' && !reason.value.trim()) {
    toast.warning('请填写依据或原因')
    return
  }
  busy.value = true
  try {
    const person = current.value
    if (mode.value === 'create')
      await api.create(
        props.storeId,
        props.view,
        command({
          name: name.value.trim(),
          role: roles[0].name,
          roles,
          primary: primary.value,
          phone: phone.value.trim() || null,
          wechatHint: wechat.value.trim(),
          ...(email.value.trim() ? { email: email.value.trim() } : {}),
        }),
      )
    else if (mode.value === 'edit' && person)
      await api.update(
        props.storeId,
        props.view,
        person.id,
        command({
          name: name.value.trim(),
          role: roles[0].name,
          roles,
          primary: status.value === 'ACTIVE' && primary.value,
          status: status.value,
          revision: person.revision,
          personRevision: person.personRevision,
          reason: reason.value.trim(),
        }),
      )
    else if (mode.value === 'method' && person)
      await api.addMethod(
        props.storeId,
        props.view,
        person.id,
        command({ type: methodType.value, value: value.value.trim(), reason: reason.value.trim() }),
      )
    else if (mode.value === 'verify' && person && method.value)
      await api.verify(
        props.storeId,
        props.view,
        person.id,
        method.value.id,
        command({
          revision: method.value.revision,
          status: methodStatus.value,
          verificationMethod: method.value.type === 'PHONE' && methodStatus.value === 'VERIFIED' ? verification.value : '',
          reason: reason.value.trim(),
        }),
      )
    else if (mode.value === 'link') {
      if (!sourceId.value || !sourceContactId.value)
        throw new Error('请选择已核实的来源门店及联系人')
      await api.link(
        props.storeId,
        props.view,
        command({
          sourceStoreId: sourceId.value,
          contactId: sourceContactId.value,
          role: roles[0].name,
          roles,
          primary: primary.value,
          reason: reason.value.trim(),
        }),
      )
    }
    mode.value = ''
    requests.clear()
    await load()
    toast.success('联系人已保存')
  } catch (e) {
    toast.error(e, '操作失败，请重试')
  } finally {
    busy.value = false
  }
}
async function searchSources() {
  try {
    const result = await crmStoreApi.list({
      view: props.view,
      keyword: sourceKeyword.value.trim(),
      size: 30,
    })
    sourceStores.value = result.items.filter((s) => s.id !== props.storeId)
  } catch (e) {
    toast.error(e, '操作失败，请重试')
  }
}
async function selectSource(id: string) {
  sourceContactId.value = ''
  sourceContacts.value = []
  try {
    const result = await api.list(id, props.view, request?.signal)
    if (sourceId.value === id) sourceContacts.value = result.filter((c) => c.status === 'ACTIVE')
  } catch (e) {
    toast.error(e, '操作失败，请重试')
  }
}
async function showHistory(person: StoreContact) {
  open('history', person)
  const version = generation
  try {
    const result = await api.changes(props.storeId, props.view, person.id, request?.signal)
    if (version === generation && current.value?.id === person.id) history.value = result
  } catch (e) {
    toast.error(e, '操作失败，请重试')
  }
}
watch(
  () => [props.storeId, props.view],
  () => {
    mode.value = ''
    requests.clear()
    load()
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  request?.abort()
  generation++
})
</script>

<template>
  <section v-loading="loading" class="store-contacts">
    <div class="contact-toolbar">
      <span>门店联系人</span
      ><el-button v-if="editable" type="primary" @click="open('create')">新增联系人</el-button>
    </div>
    <MatchCorrections v-if="view === 'ALL'" :employee-bound="employeeBound" :store-id="storeId" :contacts="contacts" @saved="load" />
    <ReviewCards :employee-bound="employeeBound" :store-id="storeId" :view="view" :contacts="contacts" @saved="load" />
    <PersonLink :employee-bound="employeeBound" :store-id="storeId" :view="view" :contacts="contacts" @saved="load" />
    <el-radio-group v-model="filter" class="contact-filters" aria-label="联系人渠道">
      <el-radio-button value="all">全部 {{ loading || error ? '—' : contacts.length }}</el-radio-button>
      <el-radio-button value="wecom"><img :src="wecomLogo" alt="企微" class="wecom-logo" />企微 {{ loading || error ? '—' : visibleCount ?? '—' }}</el-radio-button>
      <el-radio-button value="phone">有电话 {{ loading || error ? '—' : phoneContacts.length }}</el-radio-button>
    </el-radio-group>
    <small v-if="failed">部分企微状态待更新，请稍后刷新，暂勿重复添加</small>
    <p class="hint">
      角色、主要联系人及离职状态按门店维护；姓名和联系方式属于本人。电话保存后待核实，微信线索不代表企微已建联。
    </p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" /><el-button
      v-if="error"
      @click="load"
      >重新加载</el-button
    >
    <el-empty v-else-if="!loading && !contacts.length" description="尚未登记联系人" />
    <article v-for="person in visibleContacts" :key="person.id" class="contact">
      <div class="contact-toolbar">
        <strong><el-button v-if="jumpPerson && person.status === 'ACTIVE'" link type="primary" @click="emit('person', person.id)">{{ person.name }}</el-button>
          <template v-else>{{ person.name }}</template>
          <el-tag v-for="item in contactRoles(person)" :key="item.name" effect="plain">{{ item.name }}</el-tag>
        </strong
        ><span
          ><el-tag v-if="person.primary">主要联系人</el-tag
          ><el-tag v-if="person.status === 'LEFT'" type="info">离职 / 关系失效</el-tag></span
        >
      </div>
      <div v-if="person.status === 'ACTIVE'" class="wecom-relations">
        <img :src="wecomLogo" alt="企微" class="wecom-logo" />{{ stateLabel(states.get(person.id)?.status) }}
        <small v-if="states.get(person.id)?.syncedAt"> · 完整同步 {{ new Date(states.get(person.id)!.syncedAt!).toLocaleString('zh-CN') }}</small>
        <template v-if="jumpIdentity && lease && states.get(person.id)?.freshness !== 'STALE'">
          <template v-for="item in states.get(person.id)?.identities" :key="item.id">
            <el-button v-if="/^[1-9]\d{0,18}$/.test(item.id) && item.status !== 'STALE'" link type="primary"
              @click="emit('identity', item.id, lease)">查看企微客户{{ item.profile?.nickname ? ' · ' + item.profile.nickname : '' }}</el-button>
          </template>
        </template>
        <WecomIdentity :row="states.get(person.id)" :store-id="storeId" :view="view" />
      </div>
      <div v-for="channel in person.methods" :key="channel.id" class="contact-channel">
        <span
          >{{ channel.type === 'PHONE' ? '电话' : channel.type === 'EMAIL' ? '邮箱' : channel.type === 'WECHAT_HINT' ? '微信线索' : '其他联系方式' }} {{ channel.value
          }}<small>{{
            channel.type === 'PHONE' && channel.status === 'VERIFIED'
              ? '已核验'
              : channel.status === 'INVALID'
                ? '已失效'
                : channel.type === 'PHONE'
                  ? '待核实'
                  : channel.type === 'EMAIL' ? '待核实' : channel.type === 'WECHAT_HINT' ? '未确认建联' : '只读'
          }}</small></span
        >
        <el-button v-if="editable && person.status === 'ACTIVE' && channel.type === 'EMAIL'"
            size="small" @click="open('verify', person, channel)">{{ channel.status === 'INVALID' ? '恢复待核实' : '标记失效' }}</el-button>
          <el-button
          v-if="editable && person.status === 'ACTIVE' && channel.type === 'PHONE'"
          link
          type="primary"
          @click="open('verify', person, channel)"
          >核验 / 标记失效</el-button
        >
      </div>
      <div class="contact-actions">
        <el-button v-if="editable" link type="primary" @click="open('edit', person)"
          >编辑关系</el-button
        ><el-button
          v-if="editable && person.status === 'ACTIVE'"
          link
          type="primary"
          @click="open('method', person)"
          >补联系方式</el-button
        ><el-button link @click="showHistory(person)">变更记录</el-button>
      </div>
    </article>
    <el-button v-if="editable && !error" @click="open('link')">关联其他授权门店的联系人</el-button>
    <el-dialog
      :model-value="!!mode"
      :title="
        (
          {
            create: '新增联系人',
            edit: '编辑联系人与门店关系',
            method: '补充联系方式',
            verify: '维护联系方式状态',
            link: '关联已有联系人',
            history: '变更记录',
          } as Record<string, string>
        )[mode]
      "
      width="min(540px, calc(100vw - 32px))"
      append-to-body
      :close-on-click-modal="false"
      :show-close="!busy"
      :close-on-press-escape="!busy"
      @update:model-value="!$event && (mode = '')"
    >
      <el-form label-position="top" :disabled="busy" @submit.prevent="save">
        <template v-if="mode === 'link'">
          <el-form-item label="来源门店"
            ><el-input
              v-model="sourceKeyword"
              placeholder="输入门店名称"
              @keyup.enter="searchSources"
              ><template #append
                ><el-button @click="searchSources">查询</el-button></template
              ></el-input
            ></el-form-item
          >
          <el-form-item label="选择门店" required
            ><el-select v-model="sourceId" @change="selectSource"
              ><el-option
                v-for="store in sourceStores"
                :key="store.id"
                :value="store.id"
                :label="`${store.name} · ${store.address}`" /></el-select
          ></el-form-item>
          <el-form-item label="选择联系人" required
            ><el-select v-model="sourceContactId"
              ><el-option
                v-for="person in sourceContacts"
                :key="person.id"
                :value="person.id"
                :label="`${person.name} · ${roleText(person)}`" /></el-select
          ></el-form-item>
        </template>
        <el-form-item v-if="['create', 'edit'].includes(mode)" label="姓名 / 称呼" required
          ><el-input v-model="name" maxlength="100" aria-label="姓名或称呼"
        /></el-form-item>
        <el-form-item v-if="['create', 'edit', 'link'].includes(mode)" label="本店角色" required
          >
          <el-space wrap>
            <el-button v-for="item in roleOptions" :key="item.code ?? item.name"
              :type="selectedNames.includes(item.name) ? 'primary' : 'default'"
              :disabled="roleLocked" @click="toggleRole(item.name)">{{ item.name }}</el-button>
          </el-space>
          <el-input v-model="customRole" maxlength="50" placeholder="每次自填一个角色"
            aria-label="本店角色" :disabled="roleLocked" @keydown.enter.prevent="addCustom">
            <template #append><el-button :disabled="roleLocked" @click="addCustom">添加</el-button></template>
          </el-input>
          <el-space wrap>
            <el-tag v-for="item in selectedNames" :key="item" :closable="!roleLocked"
              @close="toggleRole(item)">{{ item }}</el-tag>
            <small v-if="multiRole">可多选，首项供旧版显示</small>
            <small v-else>{{ preserveRoles ? '当前仅支持单选，原有多个角色将保留' : '当前仅支持单选，选择其他角色可替换' }}</small>
          </el-space>
        </el-form-item>
        <el-form-item v-if="mode === 'create'" label="电话（选填）"
          ><el-input
            v-model="phone"
            maxlength="50"
            placeholder="手机或含区号的座机"
            aria-label="电话"
        /></el-form-item>
        <el-form-item v-if="mode === 'create'" label="邮箱（选填）">
          <el-input v-model="email" aria-label="邮箱" placeholder="name@example.com" />
        </el-form-item>
        <p v-if="mode === 'create' || (mode === 'method' && methodType === 'EMAIL') || method?.type === 'EMAIL'">邮箱属于本人，其他关联门店的有权人员也能看到。更换时请先新增，再将旧邮箱标为失效。</p>
        <el-form-item v-if="mode === 'create'" label="微信线索"
          ><el-input v-model="wechat" maxlength="200" placeholder="选填，不算已建联"
        /></el-form-item>
        <el-form-item v-if="['create', 'edit', 'link'].includes(mode)"
          ><el-checkbox v-model="primary">设为本店主要联系人</el-checkbox></el-form-item
        >
        <el-form-item v-if="mode === 'edit'" label="本店关系"
          ><el-radio-group v-model="status" @change="changeRoleStatus"
            ><el-radio value="ACTIVE">有效</el-radio
            ><el-radio value="LEFT">离职 / 关系失效</el-radio></el-radio-group
          ></el-form-item
        >
        <template v-if="mode === 'method'"
          ><el-form-item label="类型"
            ><el-radio-group v-model="methodType"
              ><el-radio value="PHONE">电话</el-radio
              ><el-radio value="EMAIL">邮箱</el-radio><el-radio value="WECHAT_HINT">微信线索</el-radio></el-radio-group
            ></el-form-item
          ><el-form-item label="联系方式" required
            ><el-input v-model="value" :maxlength="methodType === 'EMAIL' ? undefined : 200" /></el-form-item
        ></template>
        <template v-if="mode === 'verify'"
          ><p class="contact-address">{{ method?.value }}</p>
          <el-form-item label="核验状态"
            ><el-radio-group v-model="methodStatus"
              ><el-radio v-if="method?.type === 'PHONE'" value="VERIFIED">已确认可用</el-radio
              ><el-radio value="INVALID">已失效</el-radio
              ><el-radio value="PENDING">待核实</el-radio></el-radio-group
            ></el-form-item
          ><el-form-item v-if="method?.type === 'PHONE' && methodStatus === 'VERIFIED'" label="核验方式"
            ><el-radio-group v-model="verification"
              ><el-radio value="PHONE_CALL">已拨通</el-radio
              ><el-radio value="ON_SITE">现场确认</el-radio></el-radio-group
            ></el-form-item
          ></template
        >
        <el-form-item v-if="!['create', 'history'].includes(mode)" label="依据 / 原因" required
          ><el-input v-model="reason" type="textarea" maxlength="500" :rows="3"
        /></el-form-item>
        <template v-if="mode === 'history'"
          ><p v-for="entry in history" :key="entry.id">
            {{ new Date(entry.occurredAt).toLocaleString('zh-CN') }} ·
            {{ auditActorLabel(entry.actorUserId) }} · {{ entry.reason }}
          </p>
          <el-empty v-if="!history.length" description="暂无变更记录"
        /></template>
      </el-form>
      <template #footer
        ><el-button :disabled="busy" @click="mode = ''">{{
          mode === 'history' ? '关闭' : '取消'
        }}</el-button
        ><el-button v-if="mode !== 'history'" type="primary" :loading="busy" @click="save"
          >保存</el-button
        ></template
      >
    </el-dialog>
  </section>
</template>

<style scoped>
.contact-toolbar,
.contact-channel {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.hint,
small {
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}
small {
  display: block;
}
.contact {
  padding: 18px 0;
  border-top: 1px solid var(--el-border-color-lighter);
}
.contact-channel {
  margin: 12px 0;
  overflow-wrap: anywhere;
}
.contact-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.el-tag + .el-tag {
  margin-left: 6px;
}
.wecom-logo { width: 18px; height: 18px; vertical-align: middle; margin-right: 5px; }
.contact-filters { margin-top: 12px; }
.wecom-relations { margin: 12px 0; color: var(--el-color-primary); }

.contact-channel > span, .contact-address { min-width: 0; overflow-wrap: anywhere; }
</style>
