import { expect, it } from 'vitest'
import { fieldMapPaths } from '@/api/core/sales-fieldwork'

it('往返共用的路段只画一次，坏坐标和采样断点分开画', () => {
  const point = (longitude: number) => ({ longitude, latitude: 40 })
  const paths = fieldMapPaths([
    { points: [116, 116.01, 116, NaN, 116.02, 116.03].map(point) },
    { confirmed: true, points: [116.03, 116.02, 116.04].map(point) },
  ])
  expect(paths).toEqual([
    {
      path: [
        [116, 40],
        [116.01, 40],
      ],
      showDir: true,
    },
    {
      path: [
        [116.02, 40],
        [116.03, 40],
      ],
      showDir: true,
    },
    {
      path: [
        [116.02, 40],
        [116.04, 40],
      ],
      showDir: false,
    },
  ])
})

import { fieldReferencePaths, type FieldTrack } from '@/api/core/sales-fieldwork'
it('参考线只使用服务端几何，不把展示连线混入实采里程，旧接口无参考线时保持兼容', () => {
  const data = { totalDistanceMeters: 170, references: [
    { points: [{ longitude: 116, latitude: 40 }, { longitude: 116.01, latitude: 40 }] },
    { points: [{ longitude: NaN, latitude: 40 }, { longitude: 116.02, latitude: 40 }] },
  ] } as FieldTrack
  expect(fieldReferencePaths(data)).toEqual([[[116, 40], [116.01, 40]]])
  expect(data.totalDistanceMeters).toBe(170)
  expect(fieldReferencePaths({} as FieldTrack)).toEqual([])
})
