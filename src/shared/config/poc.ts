import type { PocRoute } from '../types'

export const EVENT_TIME = { start: '15:00', end: '17:30', cutoff: '15:00' } as const
export const MUNICIPALITIES = ['杉並区'] as const
export const VENUE = {
  id: 'shinkiro-coffee-v1',
  name: '蜃気楼珈琲',
  address: '東京都杉並区久我山5丁目24-35',
} as const

export const ROUTE = {
  title: '久我山〜井の頭公園 フォトウォーク',
  description: '蜃気楼珈琲を出発し、井の頭公園と玉川上水を歩き、高井戸公園と富士見ヶ丘駅を経て蜃気楼珈琲へ戻るコースです。',
  distanceKm: 8,
  walkingMinutes: 113,
  stops: ['蜃気楼珈琲', '久我山稲荷神社', 'ひょうたん橋', '玉川上水緑道（牟礼）', '高井戸公園', '富士見ヶ丘駅', '蜃気楼珈琲'],
  embedUrl: 'https://www.google.com/maps/d/embed?mid=1bJGnWsWiSoMItUNc_9mcxbu91prKOnE&ehbc=2E312F',
  mapUrl: 'https://www.google.com/maps/d/viewer?mid=1bJGnWsWiSoMItUNc_9mcxbu91prKOnE',
} as const satisfies PocRoute
