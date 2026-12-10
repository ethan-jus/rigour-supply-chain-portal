import { Workbook } from 'exceljs'
import { fieldClock, fieldworkTrack } from '@/api/core/sales-fieldwork'
import {
  assessmentNames,
  readFieldReport,
  readVisitLedger,
  visitAssessmentReason,
  visitDwellMinutes,
  type LedgerFilters,
  type ReportFilters,
  type ReportEmployee,
  type ReportVisit,
} from '@/api/core/sales-fieldwork-report'
import {
  audioClock,
  evidenceBlob,
  receivedRecordingMillis,
  storefrontEvidenceId,
  visitPhotos,
  visitRecordings,
} from '@/api/core/sales-fieldwork-review'
import { ApiError } from '@/api/core/error'
import { storeMapUrl } from '@/utils/crm-store'
import { downloadBlob } from '@/utils/file-download'
import {
  attendanceNames,
  formatStay,
  storeMileage,
  teamMemberRow,
  trackMileage,
} from './team-attendance'

function createSheet(title: string, name: string, headers: string[], widths: number[]) {
  const book = new Workbook()
  book.title = title
  const sheet = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 2 }] })
  sheet.mergeCells(1, 1, 1, headers.length)
  sheet.getCell('A1').value = title
  sheet.getCell('A1').font = { bold: true, size: 15 }
  sheet.addRow(headers).font = { bold: true }
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width
  })
  return { book, sheet }
}

async function save(book: Workbook, signal: AbortSignal) {
  signal.throwIfAborted()
  const bytes = await book.xlsx.writeBuffer()
  signal.throwIfAborted()
  downloadBlob(
    new Blob([new Uint8Array(bytes)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    book.title + '.xlsx',
  )
}

// 如果分页期间列表发生增删或换序导致重复，不交付缺行的文件。
async function* pages<T, P extends { total: number; items: T[] }>(
  read: (page: number) => Promise<P>,
  key: (row: T) => string,
  size: number,
  signal: AbortSignal,
) {
  const seen = new Set<string>()
  let total: number | undefined
  for (let page = 1; ; page++) {
    signal.throwIfAborted()
    const result = await read(page)
    signal.throwIfAborted()
    total ??= result.total
    if (total !== result.total || result.items.length !== Math.min(size, total - seen.size))
      throw new Error('查询结果已变化，请刷新后重新导出')
    for (const item of result.items) {
      const id = key(item)
      if (seen.has(id)) throw new Error('查询结果已变化，请刷新后重新导出')
      seen.add(id)
    }
    yield result
    if (seen.size === total) return
  }
}

export async function exportTeamWorkbook(
  filters: ReportFilters,
  tripUrl: (id: string) => string,
  signal: AbortSignal,
) {
  const { book, sheet } = createSheet(
    '团队外勤 ' + filters.date,
    '团队外勤',
    [
      '业务员',
      '部门',
      '出勤状态',
      '签到',
      '签退',
      '拜访数',
      '门店数',
      '有效数',
      '最近事件',
      '停留时长',
      '轨迹里程',
      '门店里程',
      '操作',
    ],
    [16, 20, 14, 12, 12, 12, 10, 10, 45, 18, 18, 18, 16],
  )
  const size = 100
  for await (const report of pages(
    (page) => readFieldReport({ ...filters, page, size }, signal),
    (row: ReportEmployee) => row.salesProfileId,
    size,
    signal,
  )) {
    for (const person of report.items) {
      const { firstIn, lastOut, latest, visiting } = teamMemberRow(person)
      sheet.addRow([
        person.employeeName,
        person.departmentName || '—',
        attendanceNames[person.status] || person.status,
        fieldClock(firstIn),
        fieldClock(lastOut),
        visiting ? person.visits.length + '（拜访中）' : person.visits.length,
        person.storeCount,
        person.effectiveVisits,
        latest ? fieldClock(latest.at) + ' ' + latest.text : '—',
        formatStay(person.staySeconds),
        trackMileage(person),
        storeMileage(person),
        { text: '查看行程', hyperlink: tripUrl(person.salesProfileId) },
      ])
    }
  }
  await save(book, signal)
}

async function storefrontImage(visit: string, signal: AbortSignal) {
  const { photos } = await visitPhotos(visit, signal)
  const id = storefrontEvidenceId(photos)
  if (!id) return null
  const blob = await evidenceBlob(visit, 'evidence/photos', id, signal)
  const bitmap = await createImageBitmap(blob)
  try {
    const scale = Math.min(1, 360 / bitmap.width, 240 / bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return {
      base64: canvas.toDataURL('image/jpeg', 0.85),
      width: canvas.width / 3,
      height: canvas.height / 3,
    }
  } finally {
    bitmap.close()
  }
}

function mediaFailure(error: unknown, signal: AbortSignal) {
  signal.throwIfAborted()
  if (error instanceof ApiError && error.status === 401) throw error
  return error instanceof ApiError && error.status === 403 ? '无权限' : '读取失败'
}

export async function exportVisitWorkbook(
  filters: LedgerFilters,
  rights: { photos: boolean; map: boolean; audio: boolean },
  signal: AbortSignal,
) {
  const dates = [filters.from, filters.to !== filters.from ? filters.to : '']
    .filter(Boolean)
    .join(' 至 ')
  const headers = [
    '日期',
    '门店',
    '地区',
    '业务员',
    '部门',
    '到店',
    '离店',
    '类型',
    '拜访数',
    '停留',
    '沟通结果',
    '录音',
    '门头照片',
    '核验',
  ]
  if (rights.map) headers.push('地图')
  const { book, sheet } = createSheet(
    ['拜访记录', dates].filter(Boolean).join(' '),
    '拜访记录',
    headers,
    [15, 36, 20, 14, 20, 12, 12, 10, 10, 14, 18, 16, 21, 36, ...(rights.map ? [20] : [])],
  )
  const maps = new Map<string, Promise<Map<string, string | null>>>()
  async function mapCell(person: string, date: string, visit: string) {
    const key = person + '/' + date
    if (!maps.has(key))
      maps.set(
        key,
        fieldworkTrack(person, date, signal).then(
          (track) =>
            new Map(
              track.visits.map((v) => [
                v.visitId,
                storeMapUrl({
                  name: v.storeName,
                  longitude: v.longitude,
                  latitude: v.latitude,
                  coordinateSystem: 'GCJ02',
                }),
              ]),
            ),
        ),
      )
    try {
      const url = (await maps.get(key)!).get(visit)
      return url ? { text: '高德地图', hyperlink: url } : '无坐标'
    } catch (error) {
      return mediaFailure(error, signal)
    }
  }

  const size = 200
  for await (const ledger of pages(
    (page) => readVisitLedger({ ...filters, page, size }, signal),
    (row: ReportVisit) => row.id,
    size,
    signal,
  )) {
    // 同时最多处理四张原图；工作簿中只保留缩略图。
    for (let start = 0; start < ledger.items.length; start += 4) {
      signal.throwIfAborted()
      await Promise.all(
        ledger.items.slice(start, start + 4).map(async (visit) => {
          const counts = ledger.storeVisitCounts?.[visit.id]
          const stay = visitDwellMinutes(visit)
          const millis =
            visit.playbackMillis ??
            (visit.verifiedFiles === visit.files ? visit.verifiedMillis : null)
          const audio = !visit.files
            ? '—'
            : !rights.audio
              ? '无权限'
              : millis == null
                ? '时长待确认'
                : audioClock(millis)
          const reason = visit.assessment === 'VALID' ? '' : visitAssessmentReason(visit)
          const row = sheet.addRow([
            visit.date,
            visit.store || visit.customer || '门店待关联',
            ledger.storeRegions?.[visit.id] || '—',
            visit.name || '—',
            visit.departmentName || '—',
            fieldClock(visit.arrived),
            visit.departed ? fieldClock(visit.departed) : '进行中',
            counts ? (counts.salespersonVisits === 1 ? '初访' : '回访') : '—',
            counts?.storeVisits ?? '—',
            stay == null ? '—' : stay + ' 分钟',
            visit.communicationResult || '未记录',
            audio,
            rights.photos ? '—' : '无权限',
            [assessmentNames[visit.assessment] || visit.assessment, reason]
              .filter(Boolean)
              .join(' · '),
          ])
          if (rights.audio && visit.files && !millis) {
            try {
              const { clips } = await visitRecordings(visit.id, signal)
              const duration = receivedRecordingMillis(clips) ?? millis
              row.getCell(12).value = duration == null ? '时长待确认' : audioClock(duration)
            } catch (error) {
              row.getCell(12).value = mediaFailure(error, signal)
            }
          }
          if (rights.map)
            row.getCell(15).value = await mapCell(visit.profileId, visit.date, visit.id)
          if (!rights.photos || !(visit.hasStorefrontPhoto ?? visit.photos > 0)) return
          try {
            const image = await storefrontImage(visit.id, signal)
            if (!image) return
            row.getCell(13).value = null
            row.height = Math.max(18, image.height * 0.75 + 4)
            const id = book.addImage({ base64: image.base64, extension: 'jpeg' })
            sheet.addImage(id, {
              tl: { col: 12, row: row.number - 1 },
              ext: { width: image.width, height: image.height },
              editAs: 'oneCell',
            })
          } catch (error) {
            row.getCell(13).value = mediaFailure(error, signal)
          }
        }),
      )
    }
  }
  await save(book, signal)
}
