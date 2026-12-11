<template>
  <el-button v-if="canPhoto || canAudio" link type="primary" @click="listenOnOpen ? listenForReview() : openEvidence()"
    >{{ listenOnOpen ? '试听申诉录音' : '查看采集证据' }}</el-button
  >
  <el-dialog v-model="open" title="拜访采集证据" width="640px" :fullscreen="expanded" append-to-body @closed="clear">

    <p v-if="loading">正在读取证据…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <section v-if="canPhoto && photos">
      <h4>
        门头照片 · 已核验 {{ photos.verifiedStorefrontPhotoCount }} / 要求
        {{ photos.requiredStorefrontPhotoCount }}
      </h4>
      <p v-if="!photos.photos.length">尚未上传门头照片</p>
      <div v-for="photo in photos.photos" :key="photo.evidenceId" class="evidence-item">
        <p>
          {{ time(photo.capturedAt) }} · <template v-if="photo.distanceToTargetMeters != null">拍摄点距门店 {{ photo.distanceToTargetMeters }} 米 · </template>
          {{ photo.evidenceStatus === 'TECHNICALLY_VERIFIED' ? '技术校验通过' : '待校验' }}
        </p>
        <el-button
          v-if="!urls[photo.evidenceId]"
          :loading="loadingMedia === photo.evidenceId"
          @click="loadMedia(photo.evidenceId, 'photo')"
          >查看照片</el-button
        >
        <img v-else :src="urls[photo.evidenceId]" alt="本次拜访采集的门头照片" decoding="async" />
      </div>
    </section>
    <section v-if="canAudio && recordings">
      <h4>拜访录音<span v-if="playback"> · {{ audioClock(playback.durationMs) }}</span></h4>
      <p v-if="!recordings.clips.length">尚未上传录音</p>
      <p v-if="listenOnOpen && heard && playback" role="status">已完成试听，可以关闭录音并提交处理结果。</p>
      <RecordingVoiceSummary v-else :activity="recordings.voiceActivity" :enabled="recordings.voiceActivityEnabled" />
      <template v-if="audioReviewRequired && recordings.voiceActivity">
        <el-button v-if="longestRange" link type="primary" :disabled="!!loadingMedia" @click="playPeriod(longestRange.period)">
          试听无人声片段 · {{ audioClock(longestRange.start) }}
        </el-button>
      </template>
      <RecordingSilenceRisk v-else-if="audioReviewRequired && recordings.silence?.durationMs" :signal="recordings.silence">
        <template v-if="audioReviewRequired" #period="{ period }">
          <el-button v-if="riskRanges.some(range => range.period === period.from)" link type="primary"
            :disabled="!!loadingMedia" @click="playPeriod(period.from)">试听此处</el-button>
        </template>
      </RecordingSilenceRisk>
      <div v-if="playback" class="evidence-item">
        <el-button v-if="!urls[playback.version]" :loading="loadingMedia === playback.version"
          @click="loadMedia(playback.version, 'audio')">读取完整录音</el-button>
        <audio v-else ref="player" :src="urls[playback.version]" controls preload="metadata"
          @loadedmetadata="startAtPeriod" @timeupdate="reportListening" @ended="reportListening" />
        <el-button v-if="lines.length" link @click="expanded = !expanded">{{ expanded ? '收起全文' : '展开全文' }}</el-button>
        <div v-for="(line, index) in lines" :key="index" class="transcript-line">
          <time>{{ audioClock(line.startMs) }}</time><strong>{{ recordingSpeaker(line.speakerId, analysis?.speakers || [], line.localSpeakerId, line.clipIndex) }}：</strong><span>{{ line.text }}</span>
        </div>
      </div>
    </section>
  </el-dialog>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { visitAnalysis, visitRecordings, prepareRecording, recordingBlob, recordingTranscript, audioClock,
  recordingSpeaker, silentPlaybackRanges, type VisitAnalysis, type VisitRecordings, type RecordingPlayback } from '@/api/core/sales-fieldwork-review'
import { apiClient } from '@/api/core/client'
import RecordingVoiceSummary from '../sales/RecordingVoiceSummary.vue'
import RecordingSilenceRisk from '../sales/RecordingSilenceRisk.vue'
import { useWorkspaceMediaVisibility } from '@/utils/background-media'
const props = defineProps<{ captureId: string; permissions: string[]; audioReviewRequired?: boolean; listenOnOpen?: boolean }>()
const emit = defineEmits<{ listened: [version: string] }>()
interface Photos {
  requiredStorefrontPhotoCount: number
  verifiedStorefrontPhotoCount: number
  photos: {
    evidenceId: string
    capturedAt: string
    distanceToTargetMeters: number | null
    evidenceStatus: string
  }[]
}
const allowed = (permission: string) =>
  props.permissions.includes(permission) || props.permissions.includes('*:*:*')
const canPhoto = computed(() => allowed('sales:evidence:sensitive:read'))
const canAudio = computed(() => allowed('sales:recording:sensitive:play'))
const analysis=ref<VisitAnalysis|null>(null),auth=useAuthStore()
const open = ref(false),
  loading = ref(false),
  loadingMedia = ref(''),
  error = ref('')
const photos = ref<Photos | null>(null),
  recordings = ref<VisitRecordings | null>(null)
const playback = ref<RecordingPlayback | null>(null)
const player = ref<HTMLAudioElement | null>(null)
const riskRanges = computed(() => recordings.value && playback.value ? silentPlaybackRanges(recordings.value, playback.value) : [])
const longestRange = computed(() => riskRanges.value.reduce<(typeof riskRanges.value)[number] | null>(
  (best, range) => !best || range.end - range.start > best.end - best.start ? range : best, null))
let seekMs: number | null = null
let heardVersion = ''
const heard = ref(false)
const lines = computed(() => recordingTranscript(analysis.value, playback.value))
const expanded = ref(false)
const urls = ref<Record<string, string>>({})
let generation = 0
let evidenceRequest: AbortController | undefined
const base = () => `/sales/management/visits/${encodeURIComponent(props.captureId)}`
const time = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false })
const message = (e: unknown) => (e instanceof Error ? e.message : '证据读取失败，请重试')
function clear() {
  generation++
  seekMs = null
  heardVersion = ''
  heard.value = false
  evidenceRequest?.abort()
  evidenceRequest = undefined
  Object.values(urls.value).forEach((url) => URL.revokeObjectURL(url))
  urls.value = {}
  analysis.value = null
  photos.value = null
  recordings.value = null
  playback.value = null
  expanded.value = false
  loadingMedia.value = ''
  loading.value = false
}
async function openEvidence(listen = false) {
  clear()
  error.value = ''
  open.value = true
  loading.value = true
  const current = generation
  evidenceRequest = new AbortController()
  const { signal } = evidenceRequest
  const jobs: Promise<void>[] = []
  if (canPhoto.value)
    jobs.push(
      apiClient.get<Photos>(`${base()}/evidence`, { signal, stayOnUnauthorized: true }).then((v) => {
        if (current === generation) photos.value = v
      }),
    )
  if (canAudio.value)
    jobs.push(
      visitRecordings(props.captureId, signal).then(async (value) => {
        if (current !== generation) return
        recordings.value = value
        if (value.clips.length) {
          const audio = await prepareRecording(props.captureId, signal)
          if (current === generation) {
            playback.value = audio
            if (listen) {
              seekMs = longestRange.value?.start ?? 0
              await loadMedia(audio.version, 'audio')
              await nextTick()
              if (current === generation && player.value && player.value.readyState >= 1) startAtPeriod()
            }
          }
        }
      }),
    )
  if(canAudio.value) jobs.push(visitAnalysis(props.captureId, signal).then(value=>{if(current===generation)analysis.value=value}))
  const results = await Promise.allSettled(jobs)
  if (current !== generation) return
  const failures = results
    .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    .map((r) => message(r.reason))
    .join('；')
  if (failures) error.value = [error.value, failures].filter(Boolean).join('；')
  loading.value = false
}
function listenForReview() {
  if (canAudio.value) void openEvidence(true)
}
defineExpose({ listenForReview })
async function loadMedia(id: string, kind: 'photo' | 'audio') {
  if ((kind === 'photo' && !canPhoto.value) || (kind === 'audio' && !canAudio.value)) return
  const current = generation
  loadingMedia.value = id
  error.value = ''
  try {
    const blob = kind === 'audio'
      ? await recordingBlob(props.captureId, id, evidenceRequest?.signal)
      : await apiClient.get<Blob>(`${base()}/evidence/photos/${encodeURIComponent(id)}`, {
          responseType: 'blob', signal: evidenceRequest?.signal, stayOnUnauthorized: true,
        })
    if (current === generation) urls.value[id] = URL.createObjectURL(blob)
  } catch (e) {
    if (current === generation) error.value = message(e)
  } finally {
    if (current === generation) loadingMedia.value = ''
  }
}
async function playPeriod(from: string) {
  const range = riskRanges.value.find(item => item.period === from)
  if (!range || !playback.value || !canAudio.value || loadingMedia.value) return
  const current = generation
  seekMs = range.start
  if (!urls.value[playback.value.version]) await loadMedia(playback.value.version, 'audio')
  await nextTick()
  if (current === generation && player.value && player.value.readyState >= 1) startAtPeriod()
}
function startAtPeriod() {
  if (seekMs == null || !player.value) return
  player.value.currentTime = seekMs / 1000
  seekMs = null
  void player.value.play().catch(() => { error.value = '已定位到标记时段，可点播放试听。' })
}
function reportListening() {
  const audio = player.value, version = playback.value?.version
  if (!props.audioReviewRequired || !audio || !version || heardVersion === version) return
  for (let i = 0; i < audio.played.length; i++) {
    const start = audio.played.start(i) * 1000, end = audio.played.end(i) * 1000
    if (end > start && (riskRanges.value.length === 0 || riskRanges.value.some(range => start < range.end && end > range.start))) {
      heardVersion = version
      heard.value = true
      emit('listened', version)
      return
    }
  }
}
function closeEvidence() {
  open.value = false
  clear()
}
watch(()=>JSON.stringify([props.captureId,auth.user?.tenantId,auth.user?.id,props.permissions]),closeEvidence)
onDeactivated(closeEvidence)
watch(useWorkspaceMediaVisibility(), (visible) => { if (!visible) closeEvidence() })
onBeforeUnmount(clear)
</script>
<style scoped>
.transcript-line {display:flex;gap:8px;line-height:1.7;padding:8px 0;}
.transcript-line time {color:var(--el-text-color-secondary);flex-shrink:0;}
.evidence-item {
  margin: 12px 0;
  padding: 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
}
.evidence-item img {
  max-width: 100%;
  max-height: 420px;
  object-fit: contain;
}
.evidence-item audio {
  width: 100%;
}
</style>
