<template>
  <el-dialog
    :model-value="true"
    :title="lead ? '修改门店提报' : '新增门店'"
    width="min(780px, calc(100vw - 32px))"
    align-center
    class="store-intake-dialog"
    :close-on-click-modal="false"
    :close-on-press-escape="!saving"
    :show-close="!saving"
    @update:model-value="!$event && close()"
  >
    <div v-if="completed" class="intake-complete" role="status">
      <el-icon class="success-icon" :class="{ returned: decision?.status === 'REJECTED' }"><component :is="decision?.status === 'REJECTED' ? Warning : CircleCheck" /></el-icon>
      <h3>{{ completed.storeId ? '门店已进入公海' : decision?.storefrontReviewAvailable ? '待补证' : decision?.status === 'REJECTED' ? '门店提报已退回' : '门店已提交审核' }}</h3>
      <p>
        {{
          decision?.reviewReason || (completed.storeId
            ? '门店资料已保存，前往公海认领后即可开展作业。'
            : '可在门店提报查看进度；审核通过后进入公海，再认领作业。')
        }}
      </p>
    </div>
    <template v-else>
      <p class="intake-note">先查公司门店。高德或天地图找到的新店，确认后直接加入公海。手动新增请附门头照，提交人工审核。</p>
      <el-alert
        v-if="contextError"
        :title="contextError"
        type="error"
        :closable="false"
        show-icon
      />
      <el-form
        label-position="top"
        :disabled="saving || loadingContext || !!contextError"
        @submit.prevent="mode === 'MANUAL' ? finishedTitle() : lookup()"
      >
        <div class="search-grid">
          <el-form-item label="门店名称" required>
            <el-input
              v-model="form.name"
              aria-label="新增门店名称"
              maxlength="200"
              placeholder="输入完整门店名称"
              @focus="nameFocused = true"
              @blur="finishedTitle"
              @keyup.enter="mode === 'MANUAL' ? finishedTitle() : lookup()"
            />
          </el-form-item>
          <el-form-item label="查找地区 · 省 / 市 / 区县" required>
            <el-select-v2
              v-model="searchArea"
              :options="searchAreaOptions"
              filterable
              aria-label="新增查找地区"
              placeholder="选择城市或区县"
              :loading="loadingContext"
            />
          </el-form-item>
        </div>
        <div class="search-actions">
          <el-button type="primary" plain :loading="searching === 'LOCAL'" @click="lookup"
            ><el-icon><Search /></el-icon>查找已有门店</el-button
          >
          <span v-if="context">新增范围：{{ context.scopeLabel }}</span>
        </div>
        <section
          v-if="lookupDone || searching === 'LOCAL'"
          class="intake-results"
          aria-label="公司门店查询结果"
          :aria-busy="searching === 'LOCAL'"
        >
          <div class="section-heading">
            <strong>{{
              searching === 'LOCAL' ? '正在查询公司门店…' : `找到 ${existing.length} 家可见门店`
            }}</strong
            ><span>最多展示 20 家，入库时还会全库查重</span>
          </div>
          <div v-for="row in existing" :key="row.id" class="candidate">
            <div class="candidate-copy">
              <strong>{{ row.name }}</strong>
              <StoreSourceBadge :source="row.creationSource" />
              <span>{{ row.address }}</span
              ><small
                >{{ businessLabel(row.businessStatus) }} ·
                {{
                  row.poolType === 'PRIVATE' ? '已在私海' : workBlocked(row) ? '暂停认领' : '在公海'
                }}</small
              >
            </div>
            <el-button
              v-if="destination(row)"
              link
              type="primary"
              @click="emit('navigate', destination(row)!, row.id)"
              >使用原档案</el-button
            >
            <span v-else class="hint">请联系管理员核验</span>
          </div>
          <p v-if="lookupDone && !existing.length" class="hint">
            当前可见范围未找到匹配门店。可手动提报缺失门店。
          </p>
          <div v-if="lookupDone" class="source-actions">
            <el-button :loading="searching === 'AMAP'" :disabled="searchDisabled" @click="searchMap"
              >地图找店</el-button
            >
            <el-button link type="primary" @click="manual()">手动填写</el-button>
          </div>
        </section>
        <p v-if="queryError" class="error" role="alert">{{ queryError }}</p>
        <p v-else-if="lookupDone && searchQuota" class="error" role="alert">
          {{ searchQuota }}可使用已有门店，或点「手动填写」提交审核。
        </p>
        <section v-if="poiSearched" class="intake-results" aria-label="地图候选门店">
          <div class="section-heading">
            <strong>{{
              searching === 'AMAP' ? '正在查询地图…' : `地图候选 ${candidates.length} 家`
            }}</strong
            ><span>核对名称、地址和位置后选择</span>
          </div>
          <div
            v-for="poi in candidates"
            :key="(poi.provider ?? 'AMAP') + ':' + poi.id"
            class="candidate"
            :class="{ selected: selectedPoi === poi }"
          >
            <div class="candidate-copy">
              <strong>{{ poi.name }}</strong>
              <StoreSourceBadge candidate :source="poi.provider ?? 'AMAP'" />
              <span>{{ areaLabel(poi.areaCode) }} · {{ poi.address || '地址未提供' }}</span
              ><small>{{ poiType(poi) }} · {{ poi.publicPhone || '未提供电话' }}</small
              ><small>POI {{ poi.id }} · {{ poi.longitude }}, {{ poi.latitude }}</small>
            </div>
            <el-button
              size="small"
              :type="selectedPoi === poi ? 'primary' : 'default'"
              @click="selectPoi(poi)"
              >{{ selectedPoi === poi ? '已选择' : '选择门店' }}</el-button
            >
          </div>
          <p v-if="!searching && !candidates.length" class="hint">
            未找到候选门店，可调整名称或地区，也可以手动提报。
          </p>
        </section>
        <div v-if="selectedPoi" class="selected-note" role="status">
          <StoreSourceBadge candidate :source="selectedPoi.provider ?? 'AMAP'" />
          <span>确认「{{ selectedPoi.name }}」后直接加入公海，无需审核。</span
          ><el-button link type="primary" @click="restoreManual(selectedPoi)"
            >资料不符，改为手动提报</el-button
          >
        </div>
        <section v-if="mode === 'MANUAL'" class="manual-fields" aria-label="手动门店资料">
          <div class="section-heading">
            <strong>手动提报资料</strong><StoreSourceBadge source="MANUAL" /><span>人工审核通过后入公海</span>
          </div>
          <el-form-item label="门店所属区县" required
            ><el-select-v2
              v-model="form.areaCode"
              :options="countyOptions"
              filterable
              aria-label="新增所属区县"
              placeholder="请选择完整省市区县"
          /></el-form-item>
          <section v-if="criteria && matchedKey === criteria" class="similar-panel" aria-label="同区相似门店" aria-live="polite">
            <div v-if="declined" class="section-heading">
              <span>已确认都不是，将提交人工审核</span>
              <el-button link type="primary" @click="declined = false">重新核对</el-button>
            </div>
            <template v-else>
              <div v-if="matchCount" class="section-heading">
                <strong>同区有 {{ matchCount }} 家相似门店</strong>
                <span>请核对分店、门牌和楼层</span>
              </div>
              <div v-if="matchCount" class="similar-list">
                <div v-for="row in publicMatches" :key="row.storeId" class="candidate">
                  <div class="candidate-copy">
                    <strong>{{ row.name }}</strong>
                    <StoreSourceBadge :source="row.creationSource" />
                    <span>{{ row.address }}</span>
                  </div>
                  <el-button link type="primary" @click="emit('navigate', 'PUBLIC', row.storeId)">查看公海门店</el-button>
                </div>
                <div v-for="row in mapMatches" :key="row.poi.provider + ':' + row.poi.id" class="candidate">
                  <div class="candidate-copy">
                    <strong>{{ row.poi.name }}</strong>
                    <StoreSourceBadge :candidate="!row.storeId" :source="row.storeId ? row.creationSource : row.poi.provider" />
                    <span>{{ row.poi.address }}</span>
                  </div>
                  <el-button v-if="row.state === 'NEW' || row.storeId" link type="primary" @click="chooseSimilar(row)">
                    {{ row.state === 'NEW' ? '选择并核对入公海' : '查看已有档案' }}
                  </el-button>
                  <span v-else class="hint">暂不可认领</span>
                </div>
              </div>
              <p v-if="checking" class="hint">{{ localBusy ? '正在核对公海门店…' : '正在核对地图门店…' }}</p>
              <p v-else-if="!matchCount && !localProblem && !mapProblem" class="hint">未发现同区相似门店，可以继续填写。</p>
              <p v-if="localProblem || mapProblem" class="hint">
                {{ localProblem }}{{ mapProblem }} 可继续手动提报。
                <el-button v-if="!checking" link type="primary" @click="restartSimilar">重新查询</el-button>
              </p>
              <el-button v-if="!checking && matchCount" @click="declined = true; saveError = ''">都不是，继续提报</el-button>
            </template>
          </section>
          <el-form-item label="详细地址" required
            ><el-input
              v-model="form.address"
              aria-label="新增详细地址"
              maxlength="500"
              placeholder="街道、门牌号、楼层等"
          /></el-form-item>
          <div class="search-grid">
            <el-form-item label="门店类型" required
              ><el-cascader
                v-model="form.storeTypeCode"
                :options="catalog.options"
                :props="{ emitPath: false, checkStrictly: true }"
                filterable
                aria-label="新增门店类型"
                placeholder="选择门店分类"
            /></el-form-item>
            <el-form-item label="公开电话"
              ><el-input
                v-model="form.publicPhone"
                aria-label="新增公开电话"
                maxlength="50"
                placeholder="选填，未核实可留空"
            /></el-form-item>
          </div>
          <el-form-item label="门头照片" required>
            <input type="file" accept="image/jpeg,image/png" aria-label="选择门头照片" @change="selectPhoto" />
            <span v-if="photoSelectionError" role="alert">{{ photoSelectionError }}</span>
            <el-button v-if="photoSelectionError && lead?.hasStorefrontPhoto" link @click="photoSelectionError = ''">沿用原照片</el-button>
            <span v-else-if="!photoSelectionError" class="hint">{{ lead?.hasStorefrontPhoto ? '未换图将沿用原照片。' : '请上传能看清完整店名的 JPG 或 PNG，须小于 16 MB。' }}</span>
          </el-form-item>
          <el-form-item label="门店位置" required
            ><p v-if="locationNeedsCheck" class="hint">
              所属区县已变化，请重新定位门店或在地图选点。
            </p>
            <p v-if="context?.pendingLocationReviewEnabled" class="hint">地图不可用时，可在门店现场使用当前位置。请核对区县和详细地址。</p>
            <CrmStoreLocationPicker
              :longitude="form.longitude"
              :latitude="form.latitude"
              :coordinate-system="form.coordinateSystem"
              :area-code="form.areaCode"
              :disabled="saving"
              @picked="pickPosition"
          /></el-form-item>
        </section>
      </el-form>
      <p v-if="saveError" class="error" role="alert">{{ saveError }}</p>
      <p v-else-if="selectedPoi && admitQuota" class="error" role="alert">
        {{ admitQuota }}请改为手动提报，补齐门头照片后提交审核。
      </p>
    </template>
    <template #footer>
      <div class="intake-footer">
        <span class="hint">{{
          completed ? '入库不会自动分配负责人' : '已有门店请维护原档案，包含私海和停业门店'
        }}</span>
        <div v-if="completed">
          <StorefrontReviewButton v-if="decision?.storefrontReviewAvailable" :key="decision.id + ':' + decision.revision" :lead="decision" @submitted="setDecision" />
          <el-button @click="emit('close')">完成</el-button
          ><el-button
            v-if="completed.storeId && context?.permissions.includes('crm:pool:public-read')"
            type="primary"
            @click="emit('navigate', 'PUBLIC', completed.storeId)"
            >前往公海</el-button
          ><el-button
            v-else-if="decision?.existingStoreId && decision.existingStoreView"
            type="primary"
            @click="emit('navigate', decision.existingStoreView, decision.existingStoreId)"
            >使用原档案</el-button
          ><el-button
            v-else-if="!completed.storeId && context?.permissions.includes('crm:lead:read')"
            type="primary"
            @click="emit('navigate', 'LEADS')"
            >查看提报</el-button
          >
        </div>
        <div v-else>
          <el-button :disabled="saving" @click="close">取消</el-button
          ><el-button v-if="selectedPoi" type="primary" :loading="saving" :disabled="admitDisabled" @click="admit"
            >确认入公海</el-button
          ><el-button
            v-else-if="mode === 'MANUAL'"
            type="primary"
            :loading="saving"
            :disabled="loadingContext || !!contextError || requiresReview"
            @click="submit"
            >{{ checking ? '核对门店中…' : requiresReview ? '请先核对相似门店' : lead ? '重新提交审核' : '提交审核' }}</el-button
          >
        </div>
      </div>
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import StoreSourceBadge from './StoreSourceBadge.vue'
import { useStorePoiGuard } from '@/composables/useStorePoiGuard'
import { convertGps, hasMapCoordinates } from '@/utils/map-coordinates'
import { randomId } from '@/utils/random-id'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { CircleCheck, Search, Warning } from '@element-plus/icons-vue'
import {
  crmStoreApi,
  type SimilarMapStore,
  type SimilarPublicStore,
  type StoreAdmission,
  type StoreContext,
  type StoreLead,
  type StoreLeadCommand,
  type StorePoi,
  type StoreMatch,
  type StoreView,
} from '@/api/core/crm-store'
import type { DictItemView } from '@/api/core/business-settings'
import {
  storeLeadAreaOptions,
  storePoiErrorMessage,
  STORE_BUSINESS_STATUS_LABELS,
  storeWorkBlocked,
} from '@/utils/crm-store'
import { storeClassificationCatalog } from '@/utils/crm-store-classification'
import CrmStoreLocationPicker from './CrmStoreLocationPicker.vue'
import StorefrontReviewButton from './StorefrontReviewButton.vue'
const props = defineProps<{
  storeTypes: DictItemView[]
  statuses: DictItemView[]
  lead?: StoreLead
  initialArea?: string
  initialKeyword?: string
}>()
const emit = defineEmits<{ close: []; saved: []; navigate: [view: StoreView, id?: string] }>()
const context = ref<StoreContext | null>(null),
  loadingContext = ref(true),
  contextError = ref('')
const mode = ref<'SEARCH' | 'MANUAL'>(props.lead ? 'MANUAL' : 'SEARCH')
const form = reactive({
  requestId: randomId(),
  name: props.lead?.name ?? props.initialKeyword ?? '',
  address: props.lead?.address ?? '',
  areaCode: props.lead?.areaCode ?? '',
  longitude: props.lead?.longitude ?? undefined,
  latitude: props.lead?.latitude ?? undefined,
  coordinateSystem: props.lead?.coordinateSystem ?? 'GCJ02',
  storeTypeCode: props.lead?.storeTypeCode ?? '',
  publicPhone: props.lead?.publicPhone ?? '',
})
const photo = ref<File>()
const photoSelectionError = ref('')
const decision = ref<StoreLead>()
function selectPhoto(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  saveError.value = ''
  photoSelectionError.value = ''
  if (!['image/jpeg', 'image/png'].includes(file.type) || !file.size || file.size >= 16 * 1024 * 1024) {
    input.value = ''
    photo.value = undefined
    photoSelectionError.value = '请选择非空且小于 16 MB 的 JPG 或 PNG 门头照片'
    return
  }
  photo.value = file
}
const selectedEvidenceId = ref<string>()
const locationNeedsCheck = ref(false)
watch(
  () => form.areaCode,
  () => {
    locationNeedsCheck.value = form.longitude != null || form.latitude != null
    form.longitude = undefined
    form.latitude = undefined
  },
  { flush: 'sync' },
)
const searchArea = ref(props.lead?.areaCode ?? props.initialArea ?? '')
const searchAreaOptions = computed(() => storeLeadAreaOptions(context.value?.areas ?? [], true))
const countyOptions = computed(() => storeLeadAreaOptions(context.value?.areas ?? []))
const labels = computed(() => new Map(searchAreaOptions.value.map((a) => [a.value, a.label])))
const areaLabel = (code: string) => labels.value.get(code) ?? code
const catalog = computed(() => storeClassificationCatalog(props.storeTypes))
const businessLabel = (code: string) =>
  props.statuses.find((s) => s.dictionaryItemCode === code)?.dictionaryItemName ??
  STORE_BUSINESS_STATUS_LABELS[code] ??
  code
const workBlocked = storeWorkBlocked
const poiType = (poi: StorePoi) =>
  poi.typeCode
    ?.split(';')
    .map((c) => catalog.value.paths.get(`POI_${c}`))
    .find(Boolean) ?? '暂未分类'
const existing = ref<StoreMatch[]>([]),
  candidates = ref<StorePoi[]>([]),
  selectedPoi = ref<StorePoi | null>(null)
const searchGuard = useStorePoiGuard()
const { disabled: searchDisabled, quotaHint: searchQuota } = searchGuard
const { disabled: admitDisabled, limited: admitLimited, quotaHint: admitQuota } = useStorePoiGuard()
const lookupDone = ref(false),
  poiSearched = ref(false),
  searching = ref<'LOCAL' | 'AMAP' | null>(null),
  queryError = ref(''),
  saveError = ref(''),
  saving = ref(false)
const completed = ref<StoreAdmission | { storeId: null } | null>(null)
let generation = 0,
  disposed = false
onBeforeUnmount(() => {
  disposed = true
  generation++
})
onMounted(async () => {
  try {
    const result = await crmStoreApi.intakeContext()
    if (disposed) return
    context.value = result
    if (result.emptyScopeReason) contextError.value = result.emptyScopeReason
    if (!searchAreaOptions.value.some((a) => a.value === searchArea.value)) searchArea.value = ''
    if (!searchArea.value) {
      const cities = result.areas.filter((a) => a.level === 'PREFECTURE')
      if (cities.length === 1) searchArea.value = cities[0].code
    }
  } catch (e) {
    contextError.value = storePoiErrorMessage(e)
  } finally {
    loadingContext.value = false
  }
})
watch(
  () => [form.name, searchArea.value],
  () => {
    generation++
    searchGuard.clearResult()
    existing.value = []
    candidates.value = []
    selectedPoi.value = null
    lookupDone.value = false
    poiSearched.value = false
    searching.value = null
    queryError.value = ''
    saveError.value = ''
  },
  { flush: 'sync' },
)
const nameFocused = ref(false)
const criteria = computed(() => {
  if (mode.value !== 'MANUAL' || completed.value || !context.value?.similarStoresEnabled || contextError.value) return ''
  const title = form.name.trim()
  return title.length >= 2 && countyOptions.value.some(a => a.value === form.areaCode) ? form.areaCode + '/' + title : ''
})
const publicMatches = ref<SimilarPublicStore[]>([])
const externalMatches = ref<SimilarMapStore[]>([])
const mapMatches = computed(() =>
  externalMatches.value.filter(r => !r.storeId || !publicMatches.value.some(p => p.storeId === r.storeId)),
)
const matchCount = computed(() => publicMatches.value.length + mapMatches.value.length)
const matchedKey = ref('')
const declined = ref(false)
const localBusy = ref(false)
const mapBusy = ref(false)
const localProblem = ref('')
const mapProblem = ref('')
const checking = computed(() => localBusy.value || mapBusy.value)
const requiresReview = computed(() => !!criteria.value &&
  (matchedKey.value !== criteria.value || checking.value || (matchCount.value > 0 && !declined.value)))
const fromProposal = ref(false)
let active: AbortController | undefined
let deadline: ReturnType<typeof setTimeout> | undefined
function stopChecking() {
  clearTimeout(deadline)
  active?.abort()
  active = undefined
  localBusy.value = false
  mapBusy.value = false
}
function checkSimilar() {
  if (!criteria.value || matchedKey.value === criteria.value || disposed || saving.value) return
  stopChecking()
  const key = criteria.value
  matchedKey.value = key
  const name = form.name.trim()
  const area = form.areaCode
  const controller = new AbortController()
  active = controller
  const current = () => !disposed && active === controller && key === criteria.value
  localBusy.value = mapBusy.value = true
  localProblem.value = mapProblem.value = ''
  deadline = setTimeout(() => {
    if (!current()) return
    if (localBusy.value) localProblem.value = '公海核对超时。'
    if (mapBusy.value) mapProblem.value = '地图核对超时。'
    stopChecking()
  }, 6500)
  void crmStoreApi.similarStores(name, area, controller.signal).then(rows => {
    if (current()) publicMatches.value = rows.filter(r => r.state === 'PUBLIC' && r.storeId && r.areaCode === area)
  }).catch(() => {
    if (current()) localProblem.value = '公海暂时无法核对。'
  }).finally(() => {
    if (current()) {
      localBusy.value = false
      if (!mapBusy.value) clearTimeout(deadline)
    }
  })
  void crmStoreApi.similarMap(name, area, controller.signal).then(result => {
    if (!current()) return
    if (result.coordinateSystem !== 'GCJ02') throw new Error('地图坐标系不符合要求')
    externalMatches.value = result.items.filter(r => r.poi.areaCode === area && (r.state !== 'NEW' || !!r.poi.ticket))
  }).catch(() => {
    if (current()) mapProblem.value = '地图暂时无法核对。'
  }).finally(() => {
    if (current()) {
      mapBusy.value = false
      if (!localBusy.value) clearTimeout(deadline)
    }
  })
}
function restartSimilar() {
  if (saving.value || checking.value) return
  matchedKey.value = ''
  declined.value = false
  checkSimilar()
}
watch(criteria, () => {
  stopChecking()
  publicMatches.value = []
  externalMatches.value = []
  localProblem.value = mapProblem.value = ''
  matchedKey.value = ''
  declined.value = false
  if (!nameFocused.value) checkSimilar()
}, { flush: 'sync' })
function finishedTitle() {
  nameFocused.value = false
  checkSimilar()
}
function chooseSimilar(hit: SimilarMapStore) {
  if (saving.value || declined.value || !criteria.value || !mapMatches.value.includes(hit)) return
  if (hit.storeId && (hit.state === 'PUBLIC' || hit.state === 'MINE')) emit('navigate', hit.state, hit.storeId)
  else if (hit.state === 'NEW' && hit.poi.ticket) {
    selectPoi(hit.poi)
    fromProposal.value = true
  }
}
function restoreManual(poi: StorePoi) {
  if (!fromProposal.value) { manual(poi); return }
  fromProposal.value = false
  selectedPoi.value = null
  saveError.value = ''
  mode.value = 'MANUAL'
}
onBeforeUnmount(stopChecking)
function close() {
  if (!saving.value) emit('close')
}
function destination(row: StoreMatch): StoreView | null {
  const permissions = context.value?.permissions ?? []
  if (
    row.poolType === 'PUBLIC' &&
    !storeWorkBlocked(row) &&
    row.recordStatus === 'ACTIVE' &&
    permissions.includes('crm:pool:public-read')
  )
    return 'PUBLIC'
  return permissions.includes('crm:store:library-read') ? 'ALL' : null
}
function searchValid() {
  if (loadingContext.value || contextError.value || saving.value) return false
  if (!form.name.trim() || !labels.value.has(searchArea.value)) {
    queryError.value = '请填写门店名称并选择查找地区'
    return false
  }
  return true
}
async function lookup() {
  if (searching.value === 'LOCAL' || !searchValid()) return
  searchGuard.clearResult()
  const current = ++generation
  searching.value = 'LOCAL'
  queryError.value = ''
  existing.value = []
  candidates.value = []
  selectedPoi.value = null
  poiSearched.value = false
  lookupDone.value = false
  try {
    const rows = await crmStoreApi.intakeLookup(form.name.trim(), searchArea.value)
    if (current === generation) {
      existing.value = rows
      lookupDone.value = true
    }
  } catch (e) {
    if (current === generation) queryError.value = storePoiErrorMessage(e)
  } finally {
    if (current === generation) searching.value = null
  }
}
async function searchMap() {
  if (searching.value || searchDisabled.value || !lookupDone.value || !searchValid()) return
  const current = ++generation
  searching.value = 'AMAP'
  queryError.value = ''
  poiSearched.value = true
  selectedPoi.value = null
  candidates.value = []
  try {
    const rows = await crmStoreApi.intakeCandidates(form.name.trim(), searchArea.value)
    if (current !== generation) return
    candidates.value = rows
    searchGuard.received()
  } catch (e) {
    if (current !== generation) return
    poiSearched.value = false
    if (!searchGuard.limited(e)) queryError.value = `${storePoiErrorMessage(e)} 可手动提报。`
  } finally {
    if (current === generation) searching.value = null
  }
}
function selectPoi(poi: StorePoi) {
  if (saving.value) return
  if (props.lead && !poi.ticket) { manual(poi); return }
  fromProposal.value = false
  selectedPoi.value = poi
  mode.value = 'SEARCH'
  saveError.value = ''
  form.requestId = randomId()
}
function manual(poi?: StorePoi) {
  if (saving.value) return
  generation++
  searching.value = null
  poiSearched.value = false
  candidates.value = []
  searchGuard.clearResult()
  queryError.value = ''
  selectedEvidenceId.value = poi?.provider === 'TIANDITU' ? undefined : poi?.id
  if (poi) {
    form.name = poi.name
    form.areaCode = poi.areaCode
    form.address = poi.address ?? ''
    form.longitude = poi.longitude
    form.latitude = poi.latitude
    form.coordinateSystem = 'GCJ02'
    locationNeedsCheck.value = false
    form.publicPhone = props.lead ? form.publicPhone : (poi.publicPhone ?? '')
    if (!props.lead || !form.storeTypeCode) form.storeTypeCode =
      poi.typeCode
        ?.split(';')
        .map((c) => catalog.value.byCode.get(`POI_${c}`))
        .find((v) => v && v.enabled !== false)?.dictionaryItemCode ?? ''
  } else if (countyOptions.value.some((a) => a.value === searchArea.value))
    form.areaCode = searchArea.value
  selectedPoi.value = null
  mode.value = 'MANUAL'
  saveError.value = ''
  form.requestId = randomId()
}
function pickPosition(longitude: number, latitude: number, coordinateSystem: string) {
  selectedEvidenceId.value = undefined
  Object.assign(form, { longitude, latitude, coordinateSystem })
  locationNeedsCheck.value = false
}
async function admit() {
  if (!selectedPoi.value || saving.value || contextError.value || admitDisabled.value) return
  if (props.lead && !selectedPoi.value.ticket) return
  saving.value = true
  saveError.value = ''
  try {
    const poi = selectedPoi.value
    if (poi.ticket) completed.value = await crmStoreApi.admitMap(poi.ticket, form.requestId)
    else if (!poi.provider || poi.provider === 'AMAP') completed.value = await crmStoreApi.admit(poi.id, form.requestId)
    else {
      saveError.value = '门店确认信息已失效，请重新搜索。'
      return
    }
    emit('saved')
  } catch (e) {
    if (disposed) return
    if (!admitLimited(e)) saveError.value = storePoiErrorMessage(e)
  } finally {
    saving.value = false
  }
}
async function submit() {
  if (saving.value || loadingContext.value || contextError.value) return
  if (requiresReview.value) { finishedTitle(); return }
  if (
    !form.name.trim() ||
    !form.address.trim() ||
    !countyOptions.value.some((a) => a.value === form.areaCode) ||
    !form.storeTypeCode ||
    form.longitude == null ||
    form.latitude == null
  ) {
    saveError.value = '请补全名称、区县、详细地址、门店类型和门店位置'
    return
  }
  if (!hasMapCoordinates(form) || (form.longitude === 0 && form.latitude === 0)) {
    saveError.value = '门店定位无效，请在现场重新定位或选点'
    return
  }
  if (photoSelectionError.value) return
  if (!photo.value && !props.lead?.hasStorefrontPhoto) {
    saveError.value = '请上传能看清完整店名的门头照片'
    return
  }
  saving.value = true
  saveError.value = ''
  // 可编辑表单仅作为人工提报。现场 WGS84 坐标在本地转换，已选 GCJ02 点不重复转换。
  const manual = context.value?.pendingLocationReviewEnabled === true
  const [longitude, latitude] = manual && form.coordinateSystem === 'WGS84'
    ? convertGps(form.longitude, form.latitude) : [form.longitude, form.latitude]
  const command: StoreLeadCommand = {
    ...form,
    ...(manual ? { locationPending: true } : selectedEvidenceId.value ? { amapPoiId: selectedEvidenceId.value } : {}),
    coordinateSystem: manual ? 'GCJ02' : form.coordinateSystem,
    name: form.name.trim(),
    address: form.address.trim(),
    longitude,
    latitude,
    publicPhone: form.publicPhone.trim() || null,
  }
  try {
    const result = props.lead
      ? await crmStoreApi.resubmit(props.lead, command, photo.value)
      : await crmStoreApi.submit(command, photo.value)
    setDecision(result)
  } catch (e) {
    saveError.value = storePoiErrorMessage(e)
  } finally {
    saving.value = false
  }
}
function setDecision(result: StoreLead) {
  decision.value = result
  completed.value = result.status === 'APPROVED' && result.resultStoreId
    ? { storeId: result.resultStoreId, name: result.name } : { storeId: null }
  emit('saved')
}
</script>
<style scoped>
.similar-panel {
  margin-bottom: 16px;
  border-radius: 8px;
  background: var(--el-fill-color-light);
  padding: 12px 14px;
}
.similar-list {
  max-height: 295px;
  overflow-y: auto;
  margin: 8px 0;
}
.similar-panel .hint { margin: 0; }
.similar-list .candidate { background: var(--el-bg-color); }

.success-icon.returned { color: var(--el-color-warning); }
.intake-note,
.hint,
.section-heading > span,
.search-actions > span {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
.intake-note {
  margin: 0 0 16px;
}
.search-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.search-grid :deep(.el-cascader),
:deep(.el-select-v2) {
  width: 100%;
}
.search-actions,
.source-actions,
.section-heading,
.candidate,
.selected-note,
.intake-footer {
  display: flex;
  align-items: center;
  gap: 12px;
}
.section-heading,
.intake-footer {
  justify-content: space-between;
}
.section-heading {
  margin-bottom: 8px;
  font-size: 13px;
}
.intake-results,
.manual-fields {
  border-top: 1px solid var(--el-border-color-lighter);
  margin-top: 16px;
  padding-top: 14px;
}
.intake-results {
  max-height: 280px;
  overflow: auto;
}
.candidate {
  justify-content: space-between;
  padding: 10px 8px;
  border-bottom: 1px solid var(--el-border-color-extra-light);
}
.candidate.selected {
  background: var(--el-color-primary-light-9);
  border-radius: 6px;
}
.candidate-copy {
  display: grid;
  gap: 4px;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 13px;
}
.candidate-copy strong {
  color: var(--el-text-color-primary);
}
.candidate-copy span,
.candidate-copy small {
  color: var(--el-text-color-secondary);
  line-height: 1.5;
}
.candidate :deep(.el-button) {
  flex-shrink: 0;
}
.source-actions {
  margin-top: 12px;
}
.selected-note {
  margin-top: 12px;
  flex-wrap: wrap;
  color: var(--el-color-primary);
  font-size: 13px;
}
.error {
  color: var(--el-color-danger);
  margin: 12px 0 0;
  line-height: 1.6;
}
.intake-complete {
  text-align: center;
  padding: 28px 12px;
}
.intake-complete p {
  color: var(--el-text-color-secondary);
}
.success-icon {
  color: var(--el-color-success);
  font-size: 32px;
}
.intake-footer > div {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
}
.intake-footer :deep(.el-button + .el-button) {
  margin-left: 0;
}
@media (max-width: 600px) {
  .search-grid {
    grid-template-columns: 1fr;
    gap: 0;
  }
  .intake-footer,
  .section-heading {
    align-items: flex-start;
    flex-direction: column;
  }
  .intake-footer > div {
    align-self: flex-end;
  }
}
</style>
<style>
.store-intake-dialog .el-dialog__body {
  max-height: calc(100dvh - 190px);
  overflow-y: auto;
}
</style>
