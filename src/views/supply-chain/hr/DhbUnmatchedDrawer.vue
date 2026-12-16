<template>
  <el-drawer v-model="visible" title="处理订货宝账号" size="min(540px, 100vw)" destroy-on-close>
    <el-form v-if="current" label-position="top" @submit.prevent>
      <el-form-item label="待处理账号">
        <el-select v-model="selected" filterable :disabled="saving">
          <el-option
            v-for="s in items"
            :key="s.id"
            :value="s.id"
            :label="`${s.name || s.account} · ${s.department || '部门未填'} · ${s.staffId}`"
          />
        </el-select>
      </el-form-item>
      <el-descriptions :column="1" border>
        <el-descriptions-item label="来源账号">{{
          current.account || '未填写'
        }}</el-descriptions-item>
        <el-descriptions-item label="手机号">{{ current.mobile || '未填写' }}</el-descriptions-item>
        <el-descriptions-item label="未关联原因">{{ current.reason }}</el-descriptions-item>
      </el-descriptions>
      <el-form-item label="处理方式" class="decision">
        <el-radio-group v-model="ignore" :disabled="saving">
          <el-radio-button :value="false">关联在职员工</el-radio-button>
          <el-radio-button :value="true">忽略该账号</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <template v-if="!ignore">
        <el-form-item label="选择 HR 员工" required>
          <el-select
            v-model="target"
            filterable
            remote
            clearable
            :remote-method="search"
            :loading="searching"
            :disabled="saving"
            placeholder="搜索姓名、编号或手机号"
          >
            <el-option
              v-for="e in choices"
              :key="e.id"
              :value="String(e.id)"
              :label="`${e.employeeName} · ${e.employeeCode} · ${e.departmentName || '未分配部门'} · ${e.mobile || '无手机号'}`"
            />
          </el-select>
          <span v-if="current.candidateName"
            >候选员工 {{ current.candidateName }} ·
            {{ current.candidateDepartment }}，请核实身份后选择。</span
          >
        </el-form-item>
        <p>同一员工可以关联多个账号。新关联仅用于后续同步，历史归属保持不变。</p>
      </template>
      <p v-else>适用于公共账号或外部人员。来源身份信息变更后将重新核对。</p>
      <el-form-item label="处理依据" required>
        <el-input
          v-model="reason"
          type="textarea"
          :rows="3"
          :maxlength="300"
          :disabled="saving"
          show-word-limit
        />
      </el-form-item>
      <el-alert v-if="error" type="error" :closable="false" :title="error" />
    </el-form>
    <el-empty v-else description="暂无待处理账号" />
    <template #footer>
      <el-button :disabled="saving" @click="visible = false">关闭</el-button>
      <el-button
        v-if="can('hr:employee:update')"
        type="primary"
        :loading="saving"
        :disabled="!current || !reason.trim() || (!ignore && !target)"
        @click="submit"
      >
        {{ ignore ? '确认忽略' : '确认关联' }}
      </el-button>
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getHrEmployees,
  resolveStaff,
  type HrEmployeeRecord,
  type UnmatchedStaff,
} from '@/api/core/hr'
import { useSupplyPermissions } from '@/composables/useSupplyPermissions'
const { can } = useSupplyPermissions()
const visible = defineModel<boolean>({ required: true })
const props = defineProps<{ items: UnmatchedStaff[] }>()
const emit = defineEmits<{ resolved: [] }>()
const selected = ref<number>()
const current = computed(() => props.items.find((s) => s.id === selected.value))
const target = ref(''),
  reason = ref(''),
  error = ref('')
const saving = ref(false),
  searching = ref(false),
  ignore = ref(false)
const choices = ref<HrEmployeeRecord[]>([])
let generation = 0
watch(
  [visible, () => props.items],
  () => {
    selected.value = props.items[0]?.id
  },
  { immediate: true },
)
watch([current, visible, ignore], () => {
  generation++
  searching.value = false
  target.value = reason.value = error.value = ''
  choices.value = []
})
watch([current, visible], () => {
  ignore.value = false
})
async function search(keyword: string) {
  const version = ++generation
  searching.value = true
  try {
    const data = await getHrEmployees({ begin: 0, step: 30, keyword, employmentStatus: 'ACTIVE' })
    if (version === generation)
      choices.value = data.items.filter((e) => e.employmentStatus === 'ACTIVE')
  } catch {
    if (version === generation) error.value = '员工查询失败，请重试'
  } finally {
    if (version === generation) searching.value = false
  }
}
async function submit() {
  if (!current.value || saving.value || (!ignore.value && !target.value) || !reason.value.trim())
    return
  saving.value = true
  try {
    await resolveStaff(current.value.id, ignore.value ? null : target.value, reason.value.trim())
    ElMessage.success(ignore.value ? '账号已忽略' : '账号已关联')
    visible.value = false
    emit('resolved')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '处理失败，请刷新核对'
  } finally {
    saving.value = false
  }
}
</script>
<style scoped>
.decision {
  margin-top: 20px;
}
p,
span {
  font-size: 13px;
  color: var(--el-text-color-secondary);
  line-height: 1.6;
}
</style>
