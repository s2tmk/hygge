import { describe, expect, it } from 'vitest'
import { MUNICIPALITIES, ROUTE, VENUE } from '../../src/shared/config/poc'

describe('PoC fixed route', () => {
  it('uses the single Kuga-yama course for every schedule', () => {
    expect(MUNICIPALITIES).toEqual(['杉並区'])
    expect(VENUE).toMatchObject({ name: '蜃気楼珈琲', address: '東京都杉並区久我山5丁目24-35' })
    expect(ROUTE).toMatchObject({
      title: '久我山〜井の頭公園 フォトウォーク',
      distanceKm: 8,
      walkingMinutes: 113,
    })
    expect(ROUTE.stops).toEqual([
      '蜃気楼珈琲',
      '久我山稲荷神社',
      'ひょうたん橋',
      '玉川上水緑道（牟礼）',
      '高井戸公園',
      '富士見ヶ丘駅',
      '蜃気楼珈琲',
    ])
    expect(ROUTE.embedUrl).toBe('https://www.google.com/maps/d/embed?mid=1bJGnWsWiSoMItUNc_9mcxbu91prKOnE&ehbc=2E312F')
    expect(ROUTE.mapUrl).toBe('https://www.google.com/maps/d/viewer?mid=1bJGnWsWiSoMItUNc_9mcxbu91prKOnE')
  })
})
