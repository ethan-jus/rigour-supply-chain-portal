<template>
  <div class="supply-page user-management-page">
    <div class="user-directory-layout">
      <DepartmentSidebar
        :departments="departmentChoices"
        :model-value="departmentId"
        @update:model-value="selectDepartment"
      />
      <section class="user-results">
        <el-alert v-if="directoryError" :title="directoryError" type="error" :closable="false" />
        <div class="user-query-toolbar">
          <OrderRegisterFilterCard
            class="order-register-filter--compact user-filters"
            :loading="loading"
            @search="search"
            @reset="resetFilters"
          >
            <template #primary>
              <div class="list-filter-field list-filter-field--text">
                <el-input
                  v-model="keyword"
                  clearable
                  placeholder="登录账号 / 员工编码"
                  aria-label="登录账号 / 员工编码"
                />
              </div>
              <div class="list-filter-field list-filter-field--person">
                <el-input
                  v-model="employeeName"
                  clearable
                  placeholder="员工姓名"
                  aria-label="员工姓名"
                />
              </div>
              <div class="list-filter-field list-filter-field--select">
                <el-select
                  v-model="roleId"
                  clearable
                  filterable
                  placeholder="角色"
                  aria-label="角色"
                >
                  <el-option
                    v-for="role in roles"
                    :key="role.id"
                    :value="role.id"
                    :label="role.name"
                  />
                </el-select>
              </div>
              <div class="list-filter-field list-filter-field--select">
                <el-input v-model="positionName" clearable placeholder="岗位" aria-label="岗位" />
              </div>
            </template>
          </OrderRegisterFilterCard>
          <div class="user-actions">
            <el-button
              v-if="access.can('supply:user:assign-role')"
              :disabled="!selected.length"
              @click="openBatch"
              >批量设置角色</el-button
            >
            <el-button v-if="access.can('supply:user:create')" type="primary" @click="edit()"
              ><SupplyActionLabel code="supply:user:create" fallback="新增"
            /></el-button>
          </div>
        </div>
        <div class="user-table-viewport">
          <el-table
            height="100%"
            v-loading="loading"
            :data="rows"
            row-key="id"
            @selection-change="selected = $event"
            ><el-table-column
              type="selection"
              width="48"
              :selectable="selectable"
            /><el-table-column prop="username" label="登录账号" min-width="150" /><el-table-column
              prop="name"
              label="员工姓名"
              min-width="120"
            /><el-table-column label="部门 / 岗位" min-width="200"
              ><template #default="{ row }"
                >{{ row.employee?.departmentName || '—' }} /
                {{ row.employee?.positionName || '—' }}</template
              ></el-table-column
            ><el-table-column label="角色" min-width="200"
              ><template #default="{ row }"
                ><el-tag v-for="r in row.roles" :key="r.roleId" style="margin: 2px">{{
                  roleName(r.roleId)
                }}</el-tag></template
              ></el-table-column
            ><el-table-column label="账号状态" min-width="220"
              ><template #default="{ row }"
                ><el-tag :type="row.usable ? 'success' : 'info'">{{
                  row.kind === 'PROTECTED'
                    ? '受保护账号'
                    : row.status === 'ACTIVE'
                      ? '启用'
                      : '禁用'
                }}</el-tag>
                <div v-if="row.unavailableReason" class="reason">
                  {{ row.unavailableReason }}
                </div></template
              ></el-table-column
            >
            <el-table-column label="创建人" min-width="130"
              ><template #default="{ row }">{{
                row.createdByName || '未记录'
              }}</template></el-table-column
            >
            <el-table-column label="创建时间" width="185"
              ><template #default="{ row }">{{
                displayDateTime(row.createdTime)
              }}</template></el-table-column
            >
            <el-table-column label="修改人" min-width="130"
              ><template #default="{ row }">{{
                row.updatedByName || '未记录'
              }}</template></el-table-column
            >
            <el-table-column label="修改时间" width="185"
              ><template #default="{ row }">{{
                displayDateTime(row.updatedTime)
              }}</template></el-table-column
            >
            <!-- @vue-generic {SupplyMember} -->
            <el-table-column label="操作" width="340" fixed="right"
              ><template #default="{ row }"
                ><el-button
                  v-if="access.can('supply:role:grant')"
                  link
                  type="primary"
                  @click="previewPermissions(row.id)"
                  >权限预览</el-button
                ><el-button
                  v-if="
                    row.employeeCode &&
                    (crmCan('crm:customer:read') || crmCan('crm:customer:assign-owner'))
                  "
                  link
                  type="primary"
                  @click="customersDrawer?.open(row)"
                  >负责客户</el-button
                ><template v-if="row.kind !== 'PROTECTED' && !row.managementLocked"
                  ><el-button
                    v-if="access.can('supply:user:update')"
                    link
                    type="primary"
                    @click="edit(row)"
                    ><SupplyActionLabel code="supply:user:update" fallback="编辑" /></el-button
                  ><el-button
                    v-if="access.can('supply:user:disable')"
                    :disabled="
                      isSelf(row.id) ||
                      (row.status !== 'ACTIVE' && !access.can('supply:user:assign-role'))
                    "
                    :title="
                      isSelf(row.id)
                        ? '不能禁用当前登录用户'
                        : row.status !== 'ACTIVE' && !access.can('supply:user:assign-role')
                          ? '重新启用需具备分配角色权限'
                          : undefined
                    "
                    link
                    @click="toggle(row)"
                    >{{ row.status === 'ACTIVE' ? '禁用' : '启用' }}</el-button
                  ><el-button
                    v-if="access.can('supply:user:reset-password')"
                    link
                    @click="password(row)"
                    ><SupplyActionLabel
                      code="supply:user:reset-password"
                      fallback="重置密码" /></el-button
                  ><el-button
                    v-if="access.can('supply:user:delete')"
                    :disabled="isSelf(row.id) || row.status !== 'DISABLED'"
                    :title="
                      isSelf(row.id)
                        ? '不能删除当前登录用户'
                        : row.status !== 'DISABLED'
                          ? '请先禁用用户，再删除'
                          : undefined
                    "
                    link
                    type="danger"
                    @click="remove(row)"
                    ><SupplyActionLabel
                      code="supply:user:delete"
                      fallback="删除" /></el-button></template></template
            ></el-table-column>
          </el-table>
        </div>
        <ListTableFooter>
          <CompactPagination
            v-model:current-page="page"
            v-model:page-size="size"
            :total="total"
            :page-sizes="[20, 50, 100]"
            @current-change="load"
            @size-change="search"
          />
        </ListTableFooter>
      </section>
    </div>
    <el-dialog v-model="previewVisible" title="供应链权限预览" width="min(900px,96vw)">
      <template v-if="permissionPreview">
        <p>
          {{ permissionPreview.username }} · 应用版本 {{ permissionPreview.applicationVersion }}
        </p>
        <el-alert
          title="这里展示当前已生效的角色权限和数据范围。修改角色或用户配置并保存后，后续请求立即按新配置执行。"
          type="info"
          :closable="false"
        />
        <el-alert
          v-if="permissionPreview.unavailableReason"
          :title="permissionPreview.unavailableReason"
          type="warning"
          :closable="false"
        />
        <el-select
          :model-value="permissionPreview.selectedAction"
          style="width: 100%"
          filterable
          placeholder="选择操作查看完整数据范围"
          @change="(action) => previewPermissions(permissionPreview!.userId, String(action))"
        >
          <el-option
            v-for="action in permissionPreview.permissions"
            :key="action"
            :value="action"
            :label="action"
          />
        </el-select>
        <template v-if="permissionPreview.policy">
          <p>
            关联员工：{{ permissionPreview.policy.employeeCode || '受保护账号' }} · 功能授权：{{
              permissionPreview.policy.functionAllowed ? '允许' : '拒绝'
            }}
          </p>
          <el-table :data="permissionPreview.policy.clauses">
            <el-table-column label="角色"
              ><template #default="{ row }">{{ roleName(row.roleId) }}</template></el-table-column
            >
            <el-table-column prop="objectType" label="数据对象" />
            <el-table-column label="范围"
              ><template #default="{ row }">{{
                scopeDescription(row as PreviewClause)
              }}</template></el-table-column
            >
            <el-table-column label="部门"
              ><template #default="{ row }">{{
                formatLimit(row as PreviewClause)
              }}</template></el-table-column
            >
          </el-table>
          <template v-if="previewTree.length">
            <h4>按部门授权的范围</h4>
            <el-tree :data="previewTree" node-key="id" default-expand-all />
          </template>
          <p
            v-else-if="
              permissionPreview.policy.functionAllowed && !permissionPreview.policy.clauses.length
            "
          >
            本次没有匹配的数据范围。使用负责部门权限时，请核对组织架构中是否已设置该员工为部门负责人。
          </p>
          <p>多个角色的数据范围合并，只计算拥有当前功能权限的角色。</p>
        </template>
      </template>
    </el-dialog>
    <el-drawer
      v-model="visible"
      :title="editingId ? '编辑供应链用户' : '新增供应链用户'"
      size="min(760px,96vw)"
      :close-on-click-modal="false"
    >
      <el-form label-position="top">
        <template v-if="!editingId"
          ><el-form-item label="登录账号来源"
            ><el-radio-group v-model="accountMode"
              ><el-radio value="NEW">新建登录账号</el-radio
              ><el-radio value="EXISTING">使用已有登录账号</el-radio></el-radio-group
            ></el-form-item
          ><template v-if="accountMode === 'NEW'"
            ><el-form-item label="登录账号" required
              ><el-input v-model="form.username" autocomplete="off" maxlength="64" /></el-form-item
            ><el-form-item label="初始密码" required
              ><el-input
                v-model="form.initialPassword"
                type="password"
                show-password
                autocomplete="new-password"
                placeholder="8 至 12 位"
                minlength="8"
                maxlength="12"
              /><small>{{ MEMBER_PASSWORD_HINT }}</small></el-form-item
            ></template
          ><el-form-item v-else label="已有登录账号" required
            ><el-select
              v-model="form.existingUserId"
              filterable
              remote
              :remote-method="searchAccounts"
              :loading="accountLoading"
              style="width: 100%"
              ><el-option
                v-for="a in accounts"
                :key="a.id"
                :label="a.username"
                :value="a.id" /></el-select></el-form-item
        ></template>
        <el-form-item v-else label="登录账号"
          ><el-input :model-value="form.username" disabled
        /></el-form-item>
        <el-form-item label="关联员工" required
          ><el-select
            v-model="form.employeeCode"
            filterable
            remote
            :remote-method="searchEmployees"
            :loading="employeeLoading"
            :no-data-text="employeeSearchError ? '员工检索失败，请稍后重试' : '未找到匹配员工'"
            :disabled="!!editingId && !access.can('supply:user:rebind')"
            style="width: 100%"
            placeholder="按姓名或编码搜索已维护的员工"
            ><el-option
              v-for="e in candidates"
              :key="e.employeeCode"
              :value="e.employeeCode"
              :label="
                e.employeeName + ' · ' + e.employeeCode + ' · ' + (e.departmentName || '未登记部门')
              "
              :disabled="!e.usable"
              ><div>
                {{ e.employeeName }} · {{ e.employeeCode
                }}<small v-if="!e.usable">（{{ e.unavailableReason }}）</small>
              </div></el-option
            ></el-select
          ></el-form-item
        >
        <el-alert
          v-if="employeeSearchError"
          :title="employeeSearchError"
          type="error"
          :closable="false"
        />
        <el-descriptions :column="2" border
          ><el-descriptions-item label="真实姓名">{{
            employee?.employeeName || '—'
          }}</el-descriptions-item
          ><el-descriptions-item label="所属部门">{{
            employee?.departmentName || '—'
          }}</el-descriptions-item
          ><el-descriptions-item label="岗位">{{
            employee?.positionName || '—'
          }}</el-descriptions-item
          ><el-descriptions-item label="来源">HR 员工档案</el-descriptions-item></el-descriptions
        >
        <el-form-item
          v-if="editingId && access.can('supply:user:rebind')"
          label="关联更正 / 重新核验原因"
          ><el-input
            v-model="form.bindingReason"
            maxlength="500"
            placeholder="更换员工或离职后重新开通时必填"
        /></el-form-item>
        <el-form-item label="供应链角色" required
          ><RoleAssignmentEditor
            v-model="form.roles"
            :roles="roles"
            :disabled="!access.can('supply:user:assign-role')"
        /></el-form-item>
        <el-alert
          v-if="missingDepartment"
          type="warning"
          :closable="false"
          title="所选角色按负责部门授权，请先在部门管理中将该员工设为负责人。"
        />
        <el-form-item label="供应链账号状态"
          ><el-radio-group
            v-model="form.status"
            :disabled="!!editingId && (isSelf(editingId) || !access.can('supply:user:disable'))"
            ><el-radio
              value="ACTIVE"
              :disabled="
                !!editingId &&
                editingOriginalStatus !== 'ACTIVE' &&
                !access.can('supply:user:assign-role')
                  ? true
                  : undefined
              "
              >启用</el-radio
            ><el-radio value="DISABLED">禁用</el-radio></el-radio-group
          ></el-form-item
        ><el-form-item label="备注"
          ><el-input v-model="form.remark" maxlength="500" type="textarea"
        /></el-form-item> </el-form
      ><template #footer>
        <el-alert
          v-if="saveError"
          class="user-save-error"
          :title="saveError"
          type="error"
          show-icon
          :closable="false"
        />
        <el-button @click="visible = false">取消</el-button
        ><el-button type="primary" :loading="saving" @click="save">保存用户</el-button></template
      >
    </el-drawer>
    <el-drawer v-model="batchVisible" title="批量设置供应链角色" size="min(700px,95vw)"
      ><p>已选择 {{ selected.length }} 人。本批次全部成功，或全部回滚。</p>
      <el-radio-group v-model="batchMode"
        ><el-radio value="APPEND">追加角色</el-radio><el-radio value="REMOVE">移除角色</el-radio
        ><el-radio value="REPLACE">替换全部角色</el-radio></el-radio-group
      ><RoleAssignmentEditor
        v-model="batchRoles"
        :roles="roles"
        :remove-only="batchMode === 'REMOVE'"
      /><template #footer
        ><el-button @click="batchVisible = false">取消</el-button
        ><el-button type="primary" :loading="saving" @click="applyBatch"
          >预览并确认</el-button
        ></template
      ></el-drawer
    >
    <MemberCustomersDrawer ref="customersDrawer" />
  </div>
</template>
<script setup lang="ts">
import { inlineFailure } from '@/utils/feedback-state'
import SupplyActionLabel from '@/components/supply/SupplyActionLabel.vue'
import { MEMBER_PASSWORD_HINT, memberPasswordError } from '@/utils/member-password'
import { displayDateTime } from '@/utils/business-date'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import DepartmentSidebar from '@/components/supply/DepartmentSidebar.vue'
import type { ScopeReference } from '@/api/core/supply-settings'
import { toast, feedbackDialog } from '@/utils/feedback'
import {
  supplyAccessApi,
  supplySettingsApi,
  type SupplyPermissionPreview,
  type SupplyMember,
  type SupplyMemberCommand,
  type SupplyRole,
  type SupplyEmployee,
  type RoleAssignment,
  type BatchRoleCommand,
} from '@/api/core/supply-settings'
import { useAuthStore } from '@/stores/auth'
import { useSupplyAuthorizationStore } from '@/stores/supply-authorization'
import RoleAssignmentEditor from './RoleAssignmentEditor.vue'
import MemberCustomersDrawer from './MemberCustomersDrawer.vue'
import { useSupplyPermissions } from '@/composables/useSupplyPermissions'
const { can: crmCan } = useSupplyPermissions()
const customersDrawer = ref<InstanceType<typeof MemberCustomersDrawer>>()
const auth = useAuthStore()
const isSelf = (id: string) => auth.user?.id === id
const departmentId = ref<number | null>(null),
  departments = ref<ScopeReference[]>([]),
  directoryError = ref('')
const departmentChoices = computed(() =>
  departments.value.map((d) => ({
    id: Number(d.key),
    parentId: d.parentKey ? Number(d.parentKey) : null,
    label: d.name,
  })),
)
function selectDepartment(id: number | null) {
  departmentId.value = id
  selected.value = []
  search()
}
let listRequest = 0
const permissionPreview = ref<SupplyPermissionPreview | null>(null),
  previewVisible = ref(false)
async function previewPermissions(userId: string, action?: string) {
  try {
    permissionPreview.value = await supplySettingsApi.permissionPreview(userId, action)
    previewVisible.value = true
  } catch (e) {
    toast.error(e, '权限预览失败')
  }
}
const scopeName = (mode: string) =>
  ({
    SELF: '本人',
    DEPARTMENT: '部门',
    REGION: '客户地区',
    WAREHOUSE: '仓库',
    ALL: '全部',
    NONE: '无数据',
  })[mode] || mode
type PreviewClause = NonNullable<SupplyPermissionPreview['policy']>['clauses'][number]
function scopeDescription(row: PreviewClause) {
  if (row.scopeMode !== 'DEPARTMENT') return scopeName(row.scopeMode)
  const source = roles.value.find((r) => r.id === row.roleId)?.dataScope?.mode
  if (source === 'MANAGED') return '负责部门及下级部门'
  if (source === 'DEPARTMENT_TREE') return '本部门及下级部门'
  if (source === 'CUSTOM') return '指定部门（角色共用）'
  return source === 'DEPARTMENT' ? '本部门' : '部门'
}
function formatLimit(row: PreviewClause) {
  if (row.scopeMode === 'SELF') return '仅本人'
  const limit = row.departments
  if (limit.mode !== 'SPECIFIED') return limit.mode === 'ALL' ? '全部' : '无'
  const names = limit.references.map(
    (id) => departments.value.find((d) => d.key === id)?.name ?? '部门编号 ' + id,
  )
  return names.join('、') + (row.includeDescendants ? '（含下级）' : '')
}
type PreviewNode = { id: string; label: string; children: PreviewNode[] }
const previewTree = computed(() => {
  const clauses = permissionPreview.value?.policy?.clauses ?? []
  const roots = new Set<string>(),
    exact = new Set<string>()
  for (const clause of clauses) {
    if (clause.scopeMode !== 'DEPARTMENT') continue
    for (const id of clause.departments.references)
      (clause.includeDescendants ? roots : exact).add(id)
  }
  const parents = new Map(departments.value.map((d) => [d.key, d.parentKey]))
  const visible = new Map<string, PreviewNode>()
  for (const d of departments.value) {
    let id: string | null | undefined = d.key
    const seen = new Set<string>()
    while (id && !seen.has(id) && !roots.has(id)) {
      seen.add(id)
      id = parents.get(id)
    }
    if (exact.has(d.key) || (id && roots.has(id)))
      visible.set(d.key, { id: d.key, label: d.name, children: [] })
  }
  const result: PreviewNode[] = []
  for (const node of visible.values()) {
    const parent = visible.get(parents.get(node.id) ?? '')
    if (parent) parent.children.push(node)
    else result.push(node)
  }
  return result
})
const access = useSupplyAuthorizationStore(),
  loading = ref(false),
  saving = ref(false),
  visible = ref(false),
  keyword = ref(''),
  employeeName = ref(''),
  roleId = ref<string>(),
  positionName = ref(''),
  page = ref(1),
  size = ref(20),
  total = ref(0),
  editingId = ref<string | null>(null)
const rows = ref<SupplyMember[]>([]),
  selected = ref<SupplyMember[]>([]),
  roles = ref<SupplyRole[]>([]),
  candidates = ref<SupplyEmployee[]>([]),
  accounts = ref<{ id: string; username: string; status: string }[]>([]),
  employeeLoading = ref(false),
  accountLoading = ref(false),
  accountMode = ref<'NEW' | 'EXISTING'>('NEW')
const saveError = ref('')
const editingOriginalStatus = ref('ACTIVE')
const batchVisible = ref(false),
  batchMode = ref<BatchRoleCommand['mode']>('APPEND'),
  batchRoles = ref<RoleAssignment[]>([])
const empty = (): SupplyMemberCommand => ({
  existingUserId: null,
  username: '',
  initialPassword: null,
  employeeCode: '',
  status: 'ACTIVE',
  remark: null,
  version: 0,
  roles: [],

  bindingReason: null,
})
const form = reactive<SupplyMemberCommand>(empty()),
  employee = computed(() => candidates.value.find((e) => e.employeeCode === form.employeeCode))
const missingDepartment = computed(
  () =>
    form.status === 'ACTIVE' &&
    employee.value?.managedDepartmentIds?.length === 0 &&
    form.roles.some((a) =>
      roles.value.some((r) => r.id === a.roleId && r.dataScope?.mode === 'MANAGED'),
    ),
)
function selectable(row: SupplyMember) {
  return row.kind !== 'PROTECTED' && !row.managementLocked && !isSelf(row.id)
}
function roleName(id: string) {
  return roles.value.find((r) => r.id === id)?.name ?? '恢复管理角色'
}
function resetFilters() {
  keyword.value = ''
  employeeName.value = ''
  positionName.value = ''
  roleId.value = undefined
  departmentId.value = null
  search()
}
function search() {
  selected.value = []
  page.value = 1
  void load()
}
async function load() {
  const request = ++listRequest
  loading.value = true
  try {
    const data = await supplyAccessApi.members(
      keyword.value,
      page.value,
      size.value,
      departmentId.value ?? undefined,
      {
        roleId: roleId.value || undefined,
        employeeName: employeeName.value.trim() || undefined,
        positionName: positionName.value.trim() || undefined,
      },
    )
    if (request !== listRequest) return
    rows.value = data.items
    total.value = data.total
  } catch (e) {
    if (request === listRequest) {
      rows.value = []
      total.value = 0
      toast.error(e, '用户加载失败')
    }
  } finally {
    if (request === listRequest) loading.value = false
  }
}
let employeeRequest = 0
const employeeSearchError = ref('')
watch(visible, (open) => {
  if (!open) employeeRequest += 1
})
async function searchEmployees(keyword: string) {
  const request = ++employeeRequest
  const current = candidates.value.find((e) => e.employeeCode === form.employeeCode)
  candidates.value = current ? [current] : []
  employeeSearchError.value = ''
  employeeLoading.value = true
  try {
    const data = await supplyAccessApi.employees(keyword)
    if (request !== employeeRequest) return
    candidates.value = data.items
    if (current && !candidates.value.some((e) => e.employeeCode === current.employeeCode))
      candidates.value.unshift(current)
  } catch (e) {
    if (request === employeeRequest) {
      const message = e instanceof Error ? e.message : (e as { message?: string })?.message
      employeeSearchError.value = `员工检索失败：${message || '请稍后重试'}`
    }
  } finally {
    if (request === employeeRequest) employeeLoading.value = false
  }
}
async function searchAccounts(keyword: string) {
  accountLoading.value = true
  try {
    accounts.value = await supplyAccessApi.accounts(keyword)
  } catch (e) {
    toast.error(e, '账号检索失败')
  } finally {
    accountLoading.value = false
  }
}
async function edit(row?: SupplyMember) {
  saveError.value = ''
  employeeRequest += 1
  employeeSearchError.value = ''
  employeeLoading.value = false
  Object.assign(form, empty())
  editingId.value = row?.id ?? null
  editingOriginalStatus.value = row?.status ?? 'ACTIVE'
  accountMode.value = 'NEW'
  candidates.value = row?.employee ? [row.employee] : []
  if (row)
    Object.assign(
      form,
      JSON.parse(
        JSON.stringify({
          username: row.username,
          employeeCode: row.employeeCode,
          status: row.status,
          remark: row.remark,
          version: row.version,
          roles: row.roles,
        }),
      ),
    )
  visible.value = true
  if (!row) await Promise.all([searchEmployees(''), searchAccounts('')])
}
async function save() {
  if (saving.value) return
  saveError.value = ''
  if (!editingId.value && accountMode.value === 'NEW') {
    const message = memberPasswordError(form.initialPassword)
    if (message) {
      saveError.value = message
      return
    }
  }
  if (!form.employeeCode || (form.status === 'ACTIVE' && !form.roles.length)) {
    saveError.value = '请选择关联员工，启用用户至少分配一个角色'
    return
  }
  if (missingDepartment.value) return
  if (!editingId.value && accountMode.value === 'EXISTING' && !form.existingUserId) {
    saveError.value = '请选择已有登录账号'
    return
  }
  saving.value = true
  try {
    const data = JSON.parse(JSON.stringify(form)) as SupplyMemberCommand
    if (accountMode.value === 'NEW') data.existingUserId = null
    else data.initialPassword = null
    await supplyAccessApi.saveMember(editingId.value, data)
    visible.value = false
    await Promise.all([load(), access.refresh()])
    toast.success('供应链用户已保存')
  } catch (e) {
    saveError.value = inlineFailure(e, '用户保存失败，请重试')
  } finally {
    saving.value = false
  }
}
async function toggle(row: SupplyMember) {
  if (row.status !== 'ACTIVE' && !access.can('supply:user:assign-role')) {
    toast.warning('重新启用需具备分配角色权限')
    return
  }
  if (isSelf(row.id)) {
    toast.warning('不能禁用当前登录用户')
    return
  }
  try {
    const status = row.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'
    await feedbackDialog.confirm(
      `${status === 'ACTIVE' ? '启用' : '禁用'}“${row.name}”的供应链账号？`,
      '变更供应链资格',
      { type: 'warning', confirmButtonText: status === 'ACTIVE' ? '启用账号' : '禁用账号' },
    )
    await supplyAccessApi.memberStatus(row.id, status, row.version)
    toast.success(status === 'ACTIVE' ? '账号已启用' : '账号已禁用')
    await load()
  } catch (e) {
    toast.error(e, '状态变更失败')
  }
}
async function remove(row: SupplyMember) {
  if (isSelf(row.id)) {
    toast.warning('不能删除当前登录用户')
    return
  }
  try {
    await feedbackDialog.confirm(
      `永久删除${row.name}的登录账号“${row.username}”？登录凭证和所有会话将被清除，历史业务记录会保留。其他应用仍在使用的账号会被阻止删除。`,
      '永久删除账号',
      { type: 'warning', confirmButtonText: '永久删除', cancelButtonText: '取消' },
    )
    await supplyAccessApi.deleteMember(row.id, row.version)
    toast.success('登录账号已删除')
    await load()
  } catch (e) {
    toast.error(e, '删除失败')
  }
}
async function password(row: SupplyMember) {
  try {
    const result = await feedbackDialog.prompt(
      `此操作重置统一登录密码，并使原有会话失效。${MEMBER_PASSWORD_HINT}。`,
      `重置 ${row.username} 的密码`,
      {
        inputType: 'password',
        inputValidator: (value) => memberPasswordError(value) || true,
      },
    )
    await supplyAccessApi.resetPassword(row.id, result.value, row.version)
    await load()
    toast.success('密码已重置')
  } catch (e) {
    toast.error(e, '密码重置失败')
  }
}
function openBatch() {
  batchMode.value = 'APPEND'
  batchRoles.value = []
  batchVisible.value = true
}
async function applyBatch() {
  if (saving.value) return
  saving.value = true
  try {
    const command: BatchRoleCommand = {
      mode: batchMode.value,
      members: selected.value.map((r) => ({ id: r.id, version: r.version })),
      roles: JSON.parse(JSON.stringify(batchRoles.value)),
      applicationVersion: 0,
    }
    const preview = await supplyAccessApi.previewBatch(command)
    await feedbackDialog.confirm(
      `确认对 ${preview.members.length} 人${{ APPEND: '追加', REMOVE: '移除', REPLACE: '替换' }[command.mode]} ${preview.roleCount} 个角色？`,
      '批量授权预览',
      { confirmButtonText: '确认分配' },
    )
    await supplyAccessApi.assignBatch({
      ...command,
      applicationVersion: preview.applicationVersion,
    })
    batchVisible.value = false
    await Promise.all([load(), access.refresh()])
    toast.success('批量角色设置已完成')
  } catch (e) {
    toast.error(e, '批量设置失败')
  } finally {
    saving.value = false
  }
}
onMounted(async () => {
  await Promise.all([
    load(),
    supplyAccessApi
      .references('DEPARTMENT')
      .then((data) => {
        departments.value = data
      })
      .catch((e) => {
        directoryError.value = e instanceof Error ? e.message : '部门树加载失败'
      }),
    supplyAccessApi
      .memberRoles()
      .then((data) => {
        roles.value = data
      })
      .catch((e) => toast.error(e, '角色目录加载失败')),
  ])
})
</script>
<style scoped>
.supply-page.user-management-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
.user-query-toolbar {
  display: flex;
  align-items: flex-start;
  flex: none;
  gap: 12px;
  margin-bottom: 12px;
}
.user-filters {
  flex: 1;
  min-width: 0;
  border: 0;
}
.user-filters :deep(.el-card__body) {
  padding: 0;
}
.user-actions {
  display: flex;
  align-items: center;
  flex: none;
  gap: 8px;
  min-height: 34px;
}
.user-actions :deep(.el-button) {
  margin-left: 0;
}
.user-table-viewport {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.list-table-footer {
  flex: none;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
}
.user-save-error {
  margin-bottom: 12px;
  text-align: left;
}
.user-directory-layout {
  display: flex;
  flex: 1;
  gap: 18px;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.user-directory-layout :deep(.department-sidebar) {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
.user-directory-layout :deep(.department-search) {
  flex: none;
}
.user-directory-layout :deep(.el-tree) {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.user-results {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
  padding: 12px;
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  overflow: hidden;
}
.user-results > .el-alert {
  flex: none;
  margin-bottom: 12px;
}
@media (max-width: 900px) {
  .user-directory-layout {
    flex-direction: column;
    gap: 12px;
  }
  .user-directory-layout :deep(.department-sidebar) {
    flex: 0 0 160px;
  }
}
@media (max-width: 640px) {
  .user-query-toolbar {
    flex-wrap: wrap;
  }
  .user-filters {
    flex-basis: 100%;
  }
  .user-actions {
    margin-left: auto;
  }
}
.reason {
  color: #64748b;
  font-size: var(--app-font-size-base);
  margin-top: 6px;
}
:deep(.el-form-item__content) {
  gap: 8px;
}
:deep(.el-descriptions) {
  margin-bottom: 18px;
}
</style>
