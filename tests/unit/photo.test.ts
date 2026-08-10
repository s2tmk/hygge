import { describe, expect, it } from 'vitest'
import { scaledPhotoDimensions } from '../../src/client/photo'

describe('写真の送信前処理', () => {
  it('長辺を上限まで縮小し縦横比を保つ', () => {
    expect(scaledPhotoDimensions(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 })
    expect(scaledPhotoDimensions(3000, 4000, 2400)).toEqual({ width: 1800, height: 2400 })
  })

  it('上限内の写真は拡大せず、再試行時だけ段階的に縮小する', () => {
    expect(scaledPhotoDimensions(1200, 800, 1600)).toEqual({ width: 1200, height: 800 })
    expect(scaledPhotoDimensions(4000, 3000, 1600, 0.85)).toEqual({ width: 1360, height: 1020 })
  })
})
