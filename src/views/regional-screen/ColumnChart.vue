<template>
  <article
    ref="root"
    class="exhibit"
    :style="{
      '--accent-bright': palette.accentBright,
      '--accent-mid': palette.accentMid,
      '--spot-glow': palette.spotGlow,
      '--badge-border': palette.badgeBorder,
    }"
  >
    <div class="exhibit-head">
      <div class="exhibit-left">
        <span class="exhibit-accent" aria-hidden="true"></span>
        <h2 class="exhibit-title">{{ title }}</h2>
      </div>
      <div class="exhibit-right">
        <span class="exhibit-en" aria-hidden="true">{{ subtitle }}</span>
        <span v-if="relativeStores" class="exhibit-unit">最高区 100%</span>
        <span v-else-if="hasScale || storeCoverage" class="exhibit-unit">单位：{{ unit }}</span>
      </div>
    </div>
    <div class="chart-body">
      <span v-if="unreported" class="no-report">{{ unreported }}</span>
      <div
        ref="plot"
        class="plot"
        role="img"
        :aria-label="title + '，' + areas.join('、') + '经营对比'"
      ></div>
    </div>
    <div class="captions" :style="{ '--axis-left': axisLeftEm + 'em' }" aria-hidden="true">
      <span
        v-for="(area, i) in areas"
        :key="area"
        class="area-label"
        :class="{ 'is-leader': leaders.includes(i) }"
      >
        <span :class="{ compact: area.length > 5 }">{{ area }}</span>
        <small v-if="values[i] === null" class="area-missing"> —</small>
      </span>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { init, use, graphic, type ComposeOption, type ECharts } from 'echarts/core'
import { CustomChart, type CustomSeriesOption } from 'echarts/charts'
import { GridComponent, type GridComponentOption } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { type Caption, type DisplayData, formatAxisValue } from './screen'

const areas = computed(() => props.captions.map((c) => c.name))

use([CustomChart, GridComponent, CanvasRenderer])

type Option = ComposeOption<CustomSeriesOption | GridComponentOption>
type GradientStop = { offset: number; color: string }

export interface ChartPalette {
  accentBright: string
  accentMid: string
  spotGlow: string
  badgeBorder: string
  lit: GradientStop[]
  shade: GradientStop[]
  peakAura: string
  cap: string
  capGlow: string
  louver: string
  reflect: string
}

const props = defineProps<{
  captions: Caption[]
  title: string
  subtitle: string
  unit: string
  storeCoverage?: DisplayData['peopleCoverage'] | DisplayData['orderCoverage']
  values: (number | null)[]
  unreported: string
  leaders: number[]
  axisMax?: number
  axisStep?: number
  palette: ChartPalette
}>()

const root = ref<HTMLElement>()
const plot = ref<HTMLDivElement>()
let chart: ECharts | undefined
let observer: ResizeObserver | undefined
let resizeFrame: number | undefined

const hasScale = computed(
  () =>
    typeof props.axisMax === 'number' &&
    Number.isFinite(props.axisMax) &&
    props.axisMax > 0 &&
    typeof props.axisStep === 'number' &&
    Number.isFinite(props.axisStep) &&
    props.axisStep > 0,
)

// 小样本的接口只给出相对于最高区的柱高，不能将其标为家数。
const relativeStores = computed(
  () =>
    !hasScale.value &&
    (props.storeCoverage === 'READY' || props.storeCoverage === 'PARTIAL') &&
    props.values.includes(100),
)

const scaleBounds = computed(() => {
  if (relativeStores.value) {
    return { plotValues: props.values, min: 0, max: 100, step: 25, showLabels: true }
  }
  if (hasScale.value) {
    const max = props.axisMax!
    const step = props.axisStep!
    const plotValues = props.values.map((v) => (v === null ? null : (v / 100) * max))
    const minVal = Math.min(0, ...plotValues.map((n) => n ?? 0))
    const min = minVal < 0 ? Math.floor(minVal / step + 1e-9) * step : 0
    return { plotValues, min, max, step, showLabels: true }
  }
  const minVal = Math.min(0, ...props.values.map((n) => n ?? 0))
  const maxVal = Math.max(0, ...props.values.map((n) => n ?? 0))
  const top = maxVal || (minVal ? 0 : 100)
  return {
    plotValues: props.values,
    min: minVal,
    max: top,
    step: (top - minVal) / 3 || 25,
    showLabels: false,
  }
})

const axisLeftEm = computed(() => {
  if (!scaleBounds.value.showLabels) return 0.6
  const maxLen = Math.max(
    formatAxisValue(scaleBounds.value.max).length,
    formatAxisValue(scaleBounds.value.min).length,
  )
  if (maxLen >= 7) return 4.75
  if (maxLen === 6) return 4.15
  return 3.55
})

function readEm(): number {
  const host = root.value
  if (host) {
    const fs = Number.parseFloat(getComputedStyle(host).fontSize)
    if (Number.isFinite(fs) && fs > 0) return fs
  }
  return Math.min(window.innerWidth / 100, (window.innerHeight * 1.777778) / 100) || 19.2
}

function draw() {
  if (!chart) return
  const { plotValues, min: yMin, max: yMax, step, showLabels } = scaleBounds.value
  const em = readEm()
  const leftPad = Math.round(em * axisLeftEm.value)
  const rightPad = Math.round(em * 0.38)
  const topPad = Math.round(em * 1.62)
  const bottomPad = Math.round(em * 0.56)
  const axisFontSize = Math.max(11, Math.round(em * 0.76))
  const p = props.palette
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

  const option: Option = {
    animation: !reducedMotion,
    animationDuration: 680,
    animationDurationUpdate: 520,
    animationEasing: 'cubicOut',
    animationEasingUpdate: 'cubicOut',
    grid: {
      left: leftPad,
      right: rightPad,
      top: topPad,
      bottom: bottomPad,
      containLabel: false,
    },
    xAxis: {
      type: 'category',
      data: [...areas.value],
      axisLabel: { show: false },
      axisTick: { show: false },
      axisLine: {
        show: true,
        onZero: true,
        lineStyle: {
          width: 1,
          color: new graphic.LinearGradient(0, 0, 1, 0, [
            { offset: 0, color: 'rgba(255, 244, 218, 0.36)' },
            { offset: 0.9, color: 'rgba(255, 244, 218, 0.3)' },
            { offset: 1, color: 'rgba(255, 244, 218, 0.06)' },
          ]),
        },
      },
    },
    yAxis: {
      type: 'value',
      min: yMin,
      max: yMax,
      interval: step,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        show: showLabels,
        margin: Math.round(em * 0.58),
        fontSize: axisFontSize,
        fontFamily: "'MiSans VF', 'MiSans', 'Noto Sans SC Variable', sans-serif",
        fontWeight: 500,
        color: (val?: string | number) =>
          Math.abs(Number(val) - yMax) < 1e-6
            ? 'rgba(255, 232, 176, 0.94)'
            : 'rgba(246, 242, 232, 0.68)',
        formatter: (val: number) =>
          formatAxisValue(Number(val)) + (relativeStores.value ? '%' : ''),
      },
      splitLine: {
        show: true,
        showMaxLine: showLabels,
        showMinLine: false,
        lineStyle: {
          width: 1,
          type: [2, 8],
          color: 'rgba(255, 244, 220, 0.12)',
        },
      },
    },
    series: [
      {
        id: 'sculpture-bars',
        type: 'custom',
        silent: true,
        data: plotValues,
        renderItem(params, api) {
          const idx = params.dataIndex
          const raw = props.values[idx]
          const val = api.value(1) as number
          if (raw === null || raw === 0 || !Number.isFinite(val) || val === 0) {
            return null
          }

          const positive = val > 0
          const pVal = api.coord([idx, val])
          const pZero = api.coord([idx, 0])
          const size = api.size!([1, 0])
          const catW = Array.isArray(size) ? size[0] : size
          const barW = Math.max(22, catW * 0.44)
          const halfW = barW / 2
          const cx = pVal[0]
          const x = cx - halfW
          const y = Math.min(pVal[1], pZero[1])
          const h = Math.abs(pZero[1] - pVal[1])
          if (h < 1) return null

          const capH = Math.min(Math.max(2.4, em * 0.145), h)
          const capY = positive ? y : y + h - capH
          const isPeak = positive && props.leaders.includes(idx)

          const litGrad = new graphic.LinearGradient(
            0,
            positive ? 0 : 1,
            0,
            positive ? 1 : 0,
            p.lit,
          )
          const shadeGrad = new graphic.LinearGradient(
            0,
            positive ? 0 : 1,
            0,
            positive ? 1 : 0,
            p.shade,
          )

          const children: Record<string, unknown>[] = []

          if (isPeak) {
            const pillW = Math.max(38, Math.round(em * 2.38))
            const pillH = Math.max(15, Math.round(em * 0.88))
            const pillY = Math.max(2, y - pillH - Math.round(em * 0.34))
            children.push(
              {
                type: 'rect',
                name: 'aura',
                shape: { x: x - 7, y: y - 4, width: barW + 14, height: h + 4 },
                transition: ['shape'],
                enterFrom: { shape: { y: pZero[1], height: 0 } },
                style: {
                  fill: new graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: p.peakAura },
                    { offset: 0.65, color: 'rgba(0,0,0,0)' },
                    { offset: 1, color: 'rgba(0,0,0,0)' },
                  ]),
                },
              },
              {
                type: 'rect',
                name: 'pill-bg',
                shape: {
                  x: cx - pillW / 2,
                  y: pillY,
                  width: pillW,
                  height: pillH,
                  r: pillH / 2,
                },
                transition: ['shape'],
                enterFrom: { shape: { y: Math.max(2, pZero[1] - pillH) }, style: { opacity: 0 } },
                style: {
                  fill: new graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: '#ffecb8' },
                    { offset: 1, color: '#d8a64e' },
                  ]),
                  shadowBlur: 10,
                  opacity: 1,
                  shadowColor: 'rgba(246, 198, 98, 0.55)',
                },
              },
              {
                type: 'text',
                name: 'pill-txt',
                transition: ['style'],
                enterFrom: { style: { y: pZero[1] - pillH / 2, opacity: 0 } },
                style: {
                  opacity: 1,
                  text: 'TOP 1',
                  x: cx,
                  y: pillY + pillH / 2 + 0.5,
                  textAlign: 'center',
                  textVerticalAlign: 'middle',
                  fill: '#181106',
                  font: `800 ${Math.max(9, Math.round(em * 0.54))}px "MiSans VF", "MiSans", "Noto Sans SC Variable", sans-serif`,
                },
              },
            )
          }

          // 1. 双切面立体钛金棱柱
          children.push(
            {
              type: 'rect',
              name: 'lit',
              shape: { x, y, width: halfW, height: h },
              transition: ['shape'],
              enterFrom: { shape: { y: pZero[1], height: 0 } },
              style: { fill: litGrad },
            },
            {
              type: 'rect',
              name: 'shade',
              shape: { x: x + halfW, y, width: halfW, height: h },
              transition: ['shape'],
              enterFrom: { shape: { y: pZero[1], height: 0 } },
              style: { fill: shadeGrad },
            },
          )

          // 2. 微米级建筑百叶光栅纹理
          const stepY = Math.max(5.5, Math.round(em * 0.36))
          for (let ly = y + stepY; ly < y + h - 2; ly += stepY) {
            children.push({
              type: 'line',
              enterFrom: { style: { opacity: 0 } },
              shape: { x1: x + 1, y1: ly, x2: x + barW - 1, y2: ly },
              style: { stroke: p.louver, lineWidth: 0.75 },
            })
          }

          // 3. 中脊高光折光锋线
          children.push({
            type: 'rect',
            name: 'ridge',
            shape: { x: x + halfW - 0.6, y, width: 1.2, height: h },
            transition: ['shape'],
            enterFrom: { shape: { y: pZero[1], height: 0 } },
            style: {
              fill: new graphic.LinearGradient(0, positive ? 0 : 1, 0, positive ? 1 : 0, [
                { offset: 0, color: 'rgba(255, 255, 255, 0.78)' },
                { offset: 1, color: 'rgba(255, 255, 255, 0.08)' },
              ]),
            },
          })

          // 4. 顶端 CNC 游标高光棱帽
          children.push({
            type: 'rect',
            name: 'cap',
            shape: { x: x - 1.5, y: capY, width: barW + 3, height: capH, r: 1 },
            transition: ['shape'],
            enterFrom: { shape: { y: pZero[1] } },
            style: {
              fill: p.cap,
              shadowBlur: 13,
              shadowColor: p.capGlow,
            },
          })

          // 5. 展台镜面微倒影
          if (positive && yMin >= 0) {
            const refH = Math.min(Math.round(em * 0.56), h * 0.24)
            children.push({
              type: 'rect',
              name: 'reflect',
              shape: { x, y: pZero[1] + 1, width: barW, height: refH },
              transition: ['shape'],
              enterFrom: { shape: { height: 0 } },
              style: {
                fill: new graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: p.reflect },
                  { offset: 1, color: 'rgba(0, 0, 0, 0)' },
                ]),
              },
            })
          }

          return { type: 'group', children } as never
        },
      },
    ],
  }

  chart.setOption(option)
}

onMounted(() => {
  chart = init(plot.value!)
  observer = new ResizeObserver(() => {
    if (resizeFrame !== undefined) cancelAnimationFrame(resizeFrame)
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = undefined
      chart?.resize()
      draw()
    })
  })
  observer.observe(plot.value!)
  draw()
})

watch(
  () => [
    props.values,
    props.axisMax,
    props.axisStep,
    props.leaders,
    props.captions,
    props.storeCoverage,
  ],
  draw,
)

onBeforeUnmount(() => {
  if (resizeFrame !== undefined) cancelAnimationFrame(resizeFrame)
  observer?.disconnect()
  chart?.dispose()
  chart = undefined
})
</script>
