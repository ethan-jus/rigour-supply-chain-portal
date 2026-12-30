<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { toast } from '@/utils/feedback'
import { Picture, Link as LinkIcon, Upload, Delete, InfoFilled } from '@element-plus/icons-vue'
import {
  wecomBroadcasts,
  type BroadcastAudienceFilter,
  type BroadcastBatchView,
  type BroadcastPreviewResult,
  type Customer,
} from '@/api/core/wecom-customers'

const props = defineProps<{
  modelValue: boolean
  selectedRows: Customer[]
  currentFilter: BroadcastAudienceFilter
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  submitted: [batch: BroadcastBatchView]
}>()

const mode = ref<'SELECTED' | 'FILTERED'>('SELECTED')
const deduplicateByCustomer = ref(true)
const title = ref('')
const textContent = ref('')
const attachType = ref<'NONE' | 'IMAGE' | 'LINK'>('IMAGE')
const imageMediaId = ref('')
const imageFilename = ref('')
const imagePreviewUrl = ref('')
const uploadingImage = ref(false)
const linkTitle = ref('')
const linkUrl = ref('')
const linkDesc = ref('')
const linkPicUrl = ref('')

const previewing = ref(false)
const preview = ref<BroadcastPreviewResult | null>(null)
const previewError = ref('')
const submitting = ref(false)
const submitError = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

const hasContent = computed(() => {
  if (textContent.value.trim()) return true
  if (attachType.value === 'IMAGE' && imageMediaId.value) return true
  if (attachType.value === 'LINK' && linkTitle.value.trim() && linkUrl.value.trim()) return true
  return false
})

const canSubmit = computed(
  () =>
    !submitting.value &&
    !uploadingImage.value &&
    hasContent.value &&
    Boolean(preview.value && preview.value.deliverableCustomerCount > 0),
)

async function refreshPreview() {
  if (!props.modelValue) return
  if (mode.value === 'SELECTED' && !props.selectedRows.length) {
    preview.value = {
      matchedCustomerCount: 0,
      deliverableCustomerCount: 0,
      skippedCount: 0,
      senderCount: 0,
      senders: [],
      sampleCustomers: [],
    }
    return
  }
  previewing.value = true
  previewError.value = ''
  try {
    preview.value = await wecomBroadcasts.preview({
      mode: mode.value,
      identityIds: mode.value === 'SELECTED' ? props.selectedRows.map((r) => r.identityId) : undefined,
      filter: mode.value === 'FILTERED' ? props.currentFilter : undefined,
      deduplicateByCustomer: deduplicateByCustomer.value,
    })
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    previewError.value = err?.response?.data?.message || err?.message || '预览目标客户失败'
    preview.value = null
  } finally {
    previewing.value = false
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    submitError.value = ''
    previewError.value = ''
    mode.value = props.selectedRows.length > 0 ? 'SELECTED' : 'FILTERED'
    deduplicateByCustomer.value = true
    title.value = ''
    textContent.value = ''
    attachType.value = 'IMAGE'
    imageMediaId.value = ''
    imageFilename.value = ''
    imagePreviewUrl.value = ''
    linkTitle.value = ''
    linkUrl.value = ''
    linkDesc.value = ''
    linkPicUrl.value = ''
    void refreshPreview()
  },
)

watch([mode, deduplicateByCustomer], () => {
  if (props.modelValue) void refreshPreview()
})

function pickImage() {
  fileInput.value?.click()
}

function removeImage() {
  imageMediaId.value = ''
  imageFilename.value = ''
  imagePreviewUrl.value = ''
  if (fileInput.value) fileInput.value.value = ''
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
    toast.error('仅支持上传 PNG / JPG / WEBP 图片')
    input.value = ''
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    toast.error('活动海报图片大小请控制在 5MB 以内')
    input.value = ''
    return
  }
  const reader = new FileReader()
  reader.onload = async () => {
    const dataUrl = String(reader.result || '')
    const commaIdx = dataUrl.indexOf(',')
    if (commaIdx < 0) return
    const base64 = dataUrl.slice(commaIdx + 1)
    uploadingImage.value = true
    submitError.value = ''
    try {
      const res = await wecomBroadcasts.uploadImage({
        filename: file.name,
        contentType: file.type,
        base64Content: base64,
      })
      imageMediaId.value = res.mediaId
      imageFilename.value = res.filename || file.name
      imagePreviewUrl.value = dataUrl
      toast.success('活动海报已上传至企业微信')
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } }; message?: string }
      submitError.value = err?.response?.data?.message || err?.message || '上传活动图片失败'
      removeImage()
    } finally {
      uploadingImage.value = false
    }
  }
  reader.readAsDataURL(file)
}

async function submitBroadcast() {
  if (!canSubmit.value) return
  submitting.value = true
  submitError.value = ''
  try {
    const batch = await wecomBroadcasts.create({
      title: title.value.trim() || '活动消息私发',
      mode: mode.value,
      identityIds: mode.value === 'SELECTED' ? props.selectedRows.map((r) => r.identityId) : undefined,
      filter: mode.value === 'FILTERED' ? props.currentFilter : undefined,
      deduplicateByCustomer: deduplicateByCustomer.value,
      textContent: textContent.value.trim() || undefined,
      imageMediaId: attachType.value === 'IMAGE' ? imageMediaId.value || undefined : undefined,
      imageFilename: attachType.value === 'IMAGE' ? imageFilename.value || undefined : undefined,
      linkTitle: attachType.value === 'LINK' ? linkTitle.value.trim() || undefined : undefined,
      linkDesc: attachType.value === 'LINK' ? linkDesc.value.trim() || undefined : undefined,
      linkUrl: attachType.value === 'LINK' ? linkUrl.value.trim() || undefined : undefined,
      linkPicUrl: attachType.value === 'LINK' ? linkPicUrl.value.trim() || undefined : undefined,
    })
    toast.success(
      `群发任务已下发给 ${batch.acceptedSenders} 位企微对接人（共 ${batch.totalCustomers} 位客户），请在企微「群发助手」确认发送`,
    )
    emit('submitted', batch)
    emit('update:modelValue', false)
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    submitError.value = err?.response?.data?.message || err?.message || '下发群发任务失败'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="批量给客户私发消息"
    width="min(880px, 95vw)"
    :close-on-click-modal="!submitting"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="broadcast-layout">
      <div class="broadcast-editor">
        <section class="b-card">
          <div class="b-card__head">
            <span class="b-card__title">1. 选择目标客户</span>
            <div class="b-seg" role="tablist" aria-label="目标客户模式">
              <button
                type="button"
                role="tab"
                class="b-seg__btn"
                :class="{ 'is-active': mode === 'SELECTED' }"
                :disabled="!selectedRows.length"
                @click="mode = 'SELECTED'"
              >
                已勾选（{{ selectedRows.length }}）
              </button>
              <button
                type="button"
                role="tab"
                class="b-seg__btn"
                :class="{ 'is-active': mode === 'FILTERED' }"
                @click="mode = 'FILTERED'"
              >
                按当前筛选条件
              </button>
            </div>
          </div>

          <el-checkbox v-model="deduplicateByCustomer">
            同一客户被多位成员跟进时，仅由最新添加的对接人发送一次（推荐）
          </el-checkbox>

          <div v-loading="previewing" class="b-audience-box">
            <el-alert
              v-if="previewError"
              :title="previewError"
              type="warning"
              :closable="false"
              show-icon
            />
            <template v-else-if="preview">
              <div class="b-audience-stats">
                <span>
                  预计触达 <strong>{{ preview.deliverableCustomerCount }}</strong> 位客户
                </span>
                <span>
                  涉及 <strong>{{ preview.senderCount }}</strong> 位对接人
                </span>
                <span v-if="preview.skippedCount > 0" class="is-muted">
                  已自动跳过 {{ preview.skippedCount }} 位（无有效企微跟进人）
                </span>
              </div>
              <div v-if="preview.senders.length" class="b-sender-chips">
                <span
                  v-for="s in preview.senders.slice(0, 8)"
                  :key="s.userid"
                  class="b-sender-chip"
                >
                  {{ s.name }}
                  <small v-if="s.departmentName">{{ s.departmentName }}</small>
                  <b>{{ s.customerCount }}</b>
                </span>
                <span v-if="preview.senders.length > 8" class="b-sender-more">
                  等 {{ preview.senders.length }} 位对接人
                </span>
              </div>
            </template>
          </div>
        </section>

        <section class="b-card">
          <div class="b-card__title">2. 编写活动消息</div>
          <el-input
            v-model="title"
            placeholder="活动主题（内部记录标识，如：年底满减促销通知）"
            maxlength="120"
            clearable
          />
          <el-input
            v-model="textContent"
            type="textarea"
            :rows="4"
            maxlength="4000"
            show-word-limit
            placeholder="请输入要发送给客户的活动正文文案（例如：老板您好，瑞盖年底备货季开启，全场满减优惠，详情见下方海报…）"
          />

          <div class="b-attach-head">
            <span>附加物料（可选）</span>
            <el-radio-group v-model="attachType" size="small">
              <el-radio-button value="IMAGE">活动海报图片</el-radio-button>
              <el-radio-button value="LINK">活动链接卡片</el-radio-button>
              <el-radio-button value="NONE">仅发文字</el-radio-button>
            </el-radio-group>
          </div>

          <div v-if="attachType === 'IMAGE'" class="b-upload-box">
            <input
              ref="fileInput"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              class="b-file-hidden"
              @change="onFileChange"
            />
            <div v-if="imagePreviewUrl" class="b-uploaded-row">
              <img :src="imagePreviewUrl" alt="活动海报" class="b-uploaded-thumb" />
              <div class="b-uploaded-meta">
                <strong>{{ imageFilename }}</strong>
                <small>已同步至企业微信素材库</small>
              </div>
              <el-button size="small" :icon="Upload" :loading="uploadingImage" @click="pickImage">
                更换
              </el-button>
              <el-button size="small" type="danger" plain :icon="Delete" @click="removeImage">
                移除
              </el-button>
            </div>
            <button
              v-else
              type="button"
              class="b-upload-trigger"
              :disabled="uploadingImage"
              @click="pickImage"
            >
              <el-icon><Picture /></el-icon>
              <span>{{ uploadingImage ? '正在上传至企微…' : '点击上传活动海报（PNG / JPG，≤ 5MB）' }}</span>
            </button>
          </div>

          <div v-else-if="attachType === 'LINK'" class="b-link-form">
            <el-input v-model="linkTitle" placeholder="链接卡片标题（必填）" maxlength="120" />
            <el-input
              v-model="linkUrl"
              placeholder="活动落地页链接（必填，需以 https:// 开头）"
              maxlength="500"
            />
            <el-input v-model="linkDesc" placeholder="卡片副标题描述（选填）" maxlength="200" />
            <el-input
              v-model="linkPicUrl"
              placeholder="卡片封面图片 URL（选填，https:// 开头）"
              maxlength="500"
            />
          </div>
        </section>

        <el-alert v-if="submitError" :title="submitError" type="error" :closable="false" show-icon />
      </div>

      <aside class="broadcast-preview">
        <div class="b-phone">
          <div class="b-phone__bar">客户微信侧效果预览</div>
          <div class="b-phone__body">
            <div v-if="!hasContent" class="b-phone__empty">输入文案或上传活动海报后实时预览</div>

            <div v-if="textContent.trim()" class="b-bubble">
              <span class="b-bubble__avatar">售</span>
              <div class="b-bubble__text">{{ textContent.trim() }}</div>
            </div>

            <div v-if="attachType === 'IMAGE' && imagePreviewUrl" class="b-bubble">
              <span class="b-bubble__avatar">售</span>
              <div class="b-bubble__img-wrap">
                <img :src="imagePreviewUrl" alt="海报预览" />
              </div>
            </div>

            <div
              v-if="attachType === 'LINK' && (linkTitle.trim() || linkUrl.trim())"
              class="b-bubble"
            >
              <span class="b-bubble__avatar">售</span>
              <div class="b-bubble__link">
                <div class="b-bubble__link-title">{{ linkTitle.trim() || '活动链接标题' }}</div>
                <div class="b-bubble__link-row">
                  <span class="b-bubble__link-desc">
                    {{ linkDesc.trim() || linkUrl.trim() || '点击查看活动详情' }}
                  </span>
                  <span class="b-bubble__link-icon">
                    <el-icon><LinkIcon /></el-icon>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="b-tip">
          <el-icon class="b-tip__icon"><InfoFilled /></el-icon>
          <div>
            提交后将按客户对接人自动拆单，推送至对应成员企微的<strong>「客户联系 → 群发助手」</strong>，成员点击一次即可一键发出；可在「群发记录」中刷新送达状态、催办未发成员，并自动识别已删除我们的客户。
          </div>
        </div>
      </aside>
    </div>

    <template #footer>
      <el-button :disabled="submitting" @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" :disabled="!canSubmit" @click="submitBroadcast">
        下发群发任务{{
          preview && preview.deliverableCustomerCount > 0
            ? `（${preview.deliverableCustomerCount} 位客户）`
            : ''
        }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
.broadcast-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 276px;
  gap: 16px;
  align-items: start;
}

.broadcast-editor {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.b-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 9px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  &__title {
    font-size: 13px;
    font-weight: 600;
    color: #0f172a;
  }
}

.b-seg {
  display: inline-flex;
  gap: 3px;
  padding: 2px;
  background: #e2e8f0;
  border-radius: 7px;

  &__btn {
    border: 0;
    background: transparent;
    padding: 4px 10px;
    border-radius: 5px;
    font-size: 12px;
    font-weight: 500;
    color: #475569;
    cursor: pointer;

    &.is-active {
      background: #ffffff;
      color: #0f172a;
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    }

    &:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
  }
}

.b-audience-box {
  min-height: 44px;
  padding: 8px 10px;
  border-radius: 7px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.b-audience-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12.5px;
  color: #334155;
  font-variant-numeric: tabular-nums;

  strong {
    color: #2563eb;
    font-size: 14px;
  }

  .is-muted {
    color: #64748b;
  }
}

.b-sender-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.b-sender-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #1d4ed8;
  font-size: 11.5px;

  small {
    color: #64748b;
  }

  b {
    font-variant-numeric: tabular-nums;
  }
}

.b-sender-more {
  font-size: 11.5px;
  color: #64748b;
}

.b-attach-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12.5px;
  font-weight: 500;
  color: #475569;
  padding-top: 2px;
}

.b-file-hidden {
  display: none;
}

.b-upload-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 62px;
  border: 1px dashed #cbd5e1;
  border-radius: 8px;
  background: #ffffff;
  color: #475569;
  font-size: 12.5px;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease;

  &:hover:not(:disabled) {
    border-color: #2563eb;
    color: #2563eb;
  }
}

.b-uploaded-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
}

.b-uploaded-thumb {
  width: 48px;
  height: 48px;
  border-radius: 6px;
  object-fit: cover;
  border: 1px solid #e2e8f0;
  flex: none;
}

.b-uploaded-meta {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;

  strong {
    font-size: 12.5px;
    color: #0f172a;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    font-size: 11.5px;
    color: #047857;
  }
}

.b-link-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.broadcast-preview {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.b-phone {
  border-radius: 12px;
  border: 1px solid #cbd5e1;
  background: #ededed;
  overflow: hidden;

  &__bar {
    padding: 8px 12px;
    background: #ffffff;
    border-bottom: 1px solid #e2e8f0;
    font-size: 12px;
    font-weight: 600;
    color: #334155;
    text-align: center;
  }

  &__body {
    min-height: 240px;
    max-height: 360px;
    overflow-y: auto;
    padding: 12px 10px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  &__empty {
    margin: auto;
    font-size: 12px;
    color: #64748b;
    text-align: center;
    padding: 20px 10px;
  }
}

.b-bubble {
  display: flex;
  align-items: flex-start;
  gap: 7px;

  &__avatar {
    width: 28px;
    height: 28px;
    border-radius: 6px;
    background: #2563eb;
    color: #ffffff;
    font-size: 12px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }

  &__text {
    background: #ffffff;
    border-radius: 8px;
    padding: 8px 10px;
    font-size: 12.5px;
    line-height: 1.5;
    color: #0f172a;
    white-space: pre-wrap;
    word-break: break-word;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  }

  &__img-wrap {
    max-width: 170px;
    border-radius: 8px;
    overflow: hidden;
    background: #ffffff;
    border: 1px solid #e2e8f0;

    img {
      display: block;
      width: 100%;
      max-height: 200px;
      object-fit: cover;
    }
  }

  &__link {
    width: 196px;
    background: #ffffff;
    border-radius: 8px;
    padding: 9px 10px;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  }

  &__link-title {
    font-size: 12.5px;
    font-weight: 600;
    color: #0f172a;
    line-height: 1.35;
  }

  &__link-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 6px;
  }

  &__link-desc {
    font-size: 11px;
    color: #64748b;
    line-height: 1.4;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  &__link-icon {
    width: 34px;
    height: 34px;
    border-radius: 6px;
    background: #eff6ff;
    color: #2563eb;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
}

.b-tip {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 9px 11px;
  border-radius: 8px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #1e40af;
  font-size: 12px;
  line-height: 1.5;

  &__icon {
    margin-top: 2px;
    flex: none;
  }
}

@media (max-width: 780px) {
  .broadcast-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
