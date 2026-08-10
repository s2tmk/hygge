export const formatDate = (epoch: number, options?: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    ...options,
  }).format(epoch)

export const formatDatePart = (epoch: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    ...options,
  }).format(epoch)

export const formatDateTime = (epoch: number) =>
  new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(epoch)

export const experienceLabel: Record<string, string> = {
  lt_1: '1年未満',
  '1_4': '1〜4年',
  '5_9': '5〜9年',
  gte_10: '10年以上',
}

export const styleLabel: Record<string, string> = {
  natural: 'ナチュラル',
  dramatic: 'ドラマチック',
  nostalgic: 'ノスタルジック',
  pop: 'ポップ',
  minimal: 'ミニマル',
}

export const reservationLabel: Record<string, string> = {
  tentative: '仮予約',
  matched: '予約成立',
  unmatched: '予約不成立',
}
