import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const clock = Date.parse('2030-06-04T12:00:00+09:00')
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const oversizedPng = Buffer.concat([png, Buffer.alloc(6 * 1024 * 1024)])

async function resetAndSeed(page: Page) {
  expect((await page.request.post('/api/test/reset')).ok()).toBe(true)
  expect((await page.request.post('/api/test/seed')).ok()).toBe(true)
}

async function loginAs(page: Page, userId: string) {
  expect((await page.request.post('/api/test/session', { data: { userId } })).ok()).toBe(true)
  await page.goto('/schedules')
}

async function choosePhoto(page: Page, buttonName: string, buffer = png) {
  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: buttonName, exact: true }).click(),
  ])
  await fileChooser.setFiles({ name: 'photo.png', mimeType: 'image/png', buffer })
}

test.describe('Koselig C2 virtual-user journeys', () => {
  test.beforeEach(async ({ page }) => resetAndSeed(page))

  test('初回ログイン、プロフィール登録、仮予約とキャンセルを完了できる', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('button', { name: 'Googleでログイン' }).click()
    await expect(page).toHaveURL(/\/onboarding$/)
    await page.getByLabel('ニックネーム').fill('こはる')
    await expect(page.getByRole('checkbox', { name: /同性の参加者/ })).toBeDisabled()
    await page.getByText('女性', { exact: true }).click()
    await expect(page.getByRole('checkbox', { name: /同性の参加者/ })).toBeEnabled()
    await page.getByRole('checkbox', { name: /同性の参加者/ }).check()
    await page.getByRole('button', { name: 'この内容で登録する' }).click()
    await expect(page).toHaveURL(/\/schedules$/)

    const schedule = page.locator('[data-event-id="event-upcoming"]')
    await expect(schedule.locator('.date-block')).toHaveText(/^7\s*6月$/)
    await expect(schedule.getByRole('heading', { level: 2 })).toHaveText('東京都 杉並区')
    await expect(schedule).toContainText('0/5')
    await schedule.getByRole('button', { name: '仮予約する' }).click()
    await expect(schedule).toContainText('仮予約')
    await expect(schedule).toContainText('1/5')
    await expect(schedule.getByRole('button', { name: '仮予約をキャンセル' })).toHaveCount(0)
    const duplicate = await page.request.post('/api/events/event-upcoming/reservation')
    expect(duplicate.status()).toBe(409)
    expect((await duplicate.json()).error.code).toBe('already_reserved')
    await page.goto('/reservations')
    const reservation = page.locator('[data-event-id="event-upcoming"]')
    await reservation.getByRole('button', { name: '仮予約をキャンセル' }).click()
    const cancelDialog = page.getByRole('dialog', { name: '仮予約をキャンセルしますか？' })
    await expect(cancelDialog).toBeVisible()
    await cancelDialog.getByRole('button', { name: '戻る' }).click()
    await expect(reservation).toHaveCount(1)
    await reservation.getByRole('button', { name: '仮予約をキャンセル' }).click()
    await cancelDialog.getByRole('button', { name: '仮予約をキャンセルする' }).click()
    await expect(cancelDialog).toHaveCount(0)
    await expect(reservation).toHaveCount(0)
    await page.goto('/schedules')
    await expect(page.locator('[data-event-id="event-upcoming"]')).toContainText('0/5')

    for (const userId of ['user-aoi', 'user-ren', 'user-kai', 'user-yui', 'user-outlier']) {
      await page.request.post('/api/test/session', { data: { userId } })
      expect((await page.request.post('/api/events/event-upcoming/reservation')).status()).toBe(201)
    }
    await page.request.post('/api/test/session', { data: { userId: 'user-hiyori' } })
    await page.reload()
    await page.goto('/schedules')
    const fullSchedule = page.locator('[data-event-id="event-upcoming"]')
    await expect(fullSchedule).toContainText('5/5')
    await expect(fullSchedule.getByRole('button', { name: '満席' })).toBeDisabled()
  })

  test('締切後の参加グループ編成で4名成立、孤立年代と2名開催は不成立になる', async ({ page }) => {
    await page.request.post('/api/test/time', { data: { now: clock + 5 * 3_600_000 } })
    const firstRun = await page.request.post('/api/test/jobs')
    const secondRun = await page.request.post('/api/test/jobs')
    expect((await firstRun.json()).matched).toBe(2)
    expect((await secondRun.json()).matched).toBe(0)

    await loginAs(page, 'user-hiyori')
    await page.goto('/reservations')
    const matched = page.locator('[data-event-id="event-match"]')
    await expect(matched).toContainText('予約成立')
    await matched.getByRole('link', { name: '当日の案内を見る' }).click()
    await expect(page.getByRole('heading', { name: '一緒に歩く人' })).toBeVisible()
    await expect(page.locator('.person-row')).toHaveCount(4)

    await page.request.post('/api/test/session', { data: { userId: 'user-outlier' } })
    await page.reload()
    await page.goto('/reservations')
    await expect(page.locator('[data-event-id="event-match"]')).toContainText('予約不成立')

    await page.request.post('/api/test/session', { data: { userId: 'user-yui' } })
    await page.reload()
    await page.goto('/reservations')
    await expect(page.locator('[data-event-id="event-unmatched"]')).toContainText('予約不成立')

    const closed = await page.request.post('/api/events/event-match/reservation')
    expect(closed.status()).toBe(409)
    expect((await closed.json()).error.code).toBe('reservation_closed')
  })

  test('当日の固定コースとGoogleマップを選択操作なしで確認できる', async ({ page }) => {
    await loginAs(page, 'user-hiyori')

    await page.goto('/events/event-route')
    const routeMap = page.getByTitle('久我山〜井の頭公園 フォトウォークの地図')
    await expect(routeMap).toBeVisible()
    await expect(routeMap).toHaveAttribute('src', 'https://www.google.com/maps/d/embed?mid=1bJGnWsWiSoMItUNc_9mcxbu91prKOnE&ehbc=2E312F')
    await expect(page.getByRole('link', { name: /Googleマップで開く/ })).toHaveAttribute('href', 'https://www.google.com/maps/d/viewer?mid=1bJGnWsWiSoMItUNc_9mcxbu91prKOnE')
    await expect(page.getByRole('heading', { name: '久我山〜井の頭公園 フォトウォーク' })).toBeVisible()
    await expect(page.getByRole('list', { name: 'コースの経由地' }).getByRole('listitem')).toHaveCount(7)
    await expect(page.getByText(/Googleマップ準備中|ROUTE MAP PLACEHOLDER/)).toHaveCount(0)
    expect((await page.request.post('/api/events/event-route/activity', { data: {} })).status()).toBe(404)
  })

  test('目印写真チェックイン、定型連絡、欠席による3名未満中止を画面に反映する', async ({ page }) => {
    await loginAs(page, 'user-hiyori')
    await page.goto('/events/event-route')
    const actionButtons = page.locator('.checkin-actions .button')
    const desktopRects = await actionButtons.evaluateAll((buttons) => buttons.map((button) => {
      const { x, y, width } = button.getBoundingClientRect()
      return { x, y, width }
    }))
    expect(desktopRects).toHaveLength(3)
    expect(Math.max(...desktopRects.map(({ width }) => width)) - Math.min(...desktopRects.map(({ width }) => width))).toBeLessThanOrEqual(1)
    expect(Math.max(...desktopRects.map(({ y }) => y)) - Math.min(...desktopRects.map(({ y }) => y))).toBeLessThanOrEqual(1)

    await page.setViewportSize({ width: 390, height: 844 })
    const mobileRects = await actionButtons.evaluateAll((buttons) => buttons.map((button) => {
      const { x, y, width } = button.getBoundingClientRect()
      return { x, y, width }
    }))
    expect(mobileRects[0].y).toBeLessThan(mobileRects[1].y)
    expect(Math.abs(mobileRects[1].y - mobileRects[2].y)).toBeLessThanOrEqual(1)
    expect(Math.abs(mobileRects[1].width - mobileRects[2].width)).toBeLessThanOrEqual(1)
    expect(Math.abs(mobileRects[0].x - mobileRects[1].x)).toBeLessThanOrEqual(1)
    expect(Math.abs((mobileRects[0].x + mobileRects[0].width) - (mobileRects[2].x + mobileRects[2].width))).toBeLessThanOrEqual(1)

    await choosePhoto(page, 'チェックイン', oversizedPng)
    await expect(page.getByRole('img', { name: '選択した目印写真のプレビュー' })).toBeVisible()
    await expect(page.getByText('photo.png', { exact: true })).toHaveCount(0)
    await choosePhoto(page, '写真を選び直す', oversizedPng)
    await page.getByRole('button', { name: 'この写真でチェックイン' }).click()
    await expect(page.locator('.board-post').first()).toContainText('到着しました')
    await expect(page.locator('.board-post img')).toHaveCount(1)
    await page.getByRole('button', { name: '遅刻を知らせる' }).click()
    await expect(page.locator('.board-list')).toContainText('遅刻します')
    expect((await page.request.post('/api/events/event-route/board', { data: { kind: 'late' } })).status()).toBe(409)

    await page.goto('/events/event-cancel-risk')
    await page.getByRole('button', { name: '欠席を知らせる' }).click()
    const absenceDialog = page.getByRole('dialog', { name: '欠席を知らせますか？' })
    await expect(absenceDialog).toBeVisible()
    await absenceDialog.getByRole('button', { name: '戻る' }).click()
    await expect(page).toHaveURL(/\/events\/event-cancel-risk$/)
    await page.getByRole('button', { name: '欠席を知らせる' }).click()
    await absenceDialog.getByRole('button', { name: '欠席を確定する' }).click()
    await expect(page).toHaveURL(/\/reservations$/)
    await expect(page.locator('[data-event-id="event-cancel-risk"]')).toContainText('予約不成立')
  })

  test('後日アルバムで10枚上限、拡大、ダウンロード、本人削除、28日削除を確認できる', async ({ page }) => {
    await loginAs(page, 'user-hiyori')
    await page.goto('/events/event-past/album')
    for (let index = 1; index <= 10; index += 1) {
      await choosePhoto(page, '写真を追加')
      await expect(page.getByRole('img', { name: '選択したアルバム写真のプレビュー' })).toBeVisible()
      await expect(page.getByText('photo.png', { exact: true })).toHaveCount(0)
      await page.getByRole('button', { name: 'この写真を追加' }).click()
      await expect(page.locator('.upload-panel')).toContainText(`あなたの写真 ${index}/10枚`)
    }
    await expect(page.getByLabel('アルバム写真')).toBeDisabled()
    await expect(page.locator('.photo-card')).toHaveCount(10)
    await page.locator('.photo-open').first().click()
    await expect(page.getByRole('dialog', { name: '写真の拡大表示' })).toBeVisible()
    const downloadLink = page.getByRole('link', { name: 'ダウンロード' })
    await expect(downloadLink).toHaveAttribute('download', '')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      downloadLink.click(),
    ])
    expect(await download.failure()).toBeNull()
    expect(download.suggestedFilename()).toMatch(/^koselig-[\w-]+\.jpg$/)
    const downloadedPath = await download.path()
    expect(downloadedPath).not.toBeNull()
    const downloadedPhoto = await readFile(downloadedPath as string)
    expect(downloadedPhoto.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]))
    await page.getByRole('button', { name: '削除する' }).click()
    await expect(page.locator('.photo-card')).toHaveCount(9)

    await page.request.post('/api/test/time', { data: { now: clock + 29 * 86_400_000 } })
    await page.request.post('/api/test/jobs')
    await page.goto('/albums')
    await expect(page.locator('[data-event-id="event-past"]')).toHaveCount(0)
  })

  test('参加者・写真の通報、運営通知、写真/ユーザー削除、日程中止を通常画面内で実行できる', async ({ page }) => {
    await loginAs(page, 'user-hiyori')
    await page.goto('/events/event-route')
    const aoi = page.locator('.person-row').filter({ hasText: 'あおい' })
    await aoi.getByRole('button', { name: '通報' }).click()
    await page.getByLabel('通報理由').fill('集合時の言動を確認してほしい')
    await page.getByRole('button', { name: '運営へ送信する' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await page.goto('/events/event-past/album')
    await choosePhoto(page, '写真を追加')
    await page.getByRole('button', { name: 'この写真を追加' }).click()
    await page.locator('.photo-card').first().getByRole('button', { name: '通報' }).click()
    await page.getByLabel('通報理由').fill('掲載内容を確認してほしい')
    await page.getByRole('button', { name: '運営へ送信する' }).click()

    await page.request.post('/api/test/session', { data: { userId: 'user-admin' } })
    await page.reload()
    await page.goto('/settings')
    await expect(page.getByText('集合時の言動を確認してほしい')).toBeVisible()
    await expect(page.getByText('掲載内容を確認してほしい')).toBeVisible()
    await page.getByLabel('ユーザーID').fill('user-hiyori')
    await page.getByLabel('通知本文').fill('集合時刻の5分前を目安にお越しください。')
    await page.getByRole('button', { name: '通知を送る' }).click()
    await expect(page.getByText('通知を送信しました。')).toBeVisible()

    await page.getByRole('button', { name: '写真を削除' }).click()
    await page.getByRole('button', { name: 'ユーザーを削除' }).click()
    while (await page.getByRole('button', { name: '対応済みにする' }).count()) {
      const before = await page.getByRole('button', { name: '対応済みにする' }).count()
      await page.getByRole('button', { name: '対応済みにする' }).first().click()
      await expect(page.getByRole('button', { name: '対応済みにする' })).toHaveCount(before - 1)
    }
    await expect(page.getByText('未対応の通報はありません。')).toBeVisible()

    await page.goto('/events/event-route')
    await expect(page.getByRole('heading', { name: '運営操作' })).toBeVisible()
    await expect(page.locator('.operator-status-grid')).toContainText('予約成立者')
    await page.getByRole('button', { name: '日程を中止する' }).click()
    await expect(page.getByText('開催中止', { exact: true })).toBeVisible()
  })

  test('設定画面で初回登録したプロフィールを変更できる', async ({ page }) => {
    await loginAs(page, 'user-hiyori')
    await page.goto('/settings')

    await expect(page.getByLabel('ニックネーム')).toHaveValue('ひより')
    await expect(page.getByLabel('1〜4年')).toBeChecked()
    await expect(page.getByLabel('ナチュラル')).toBeChecked()
    await expect(page.getByLabel('ノスタルジック')).toBeChecked()
    await expect(page.getByLabel('女性')).toBeChecked()
    await expect(page.getByLabel('同性の参加者を希望する')).not.toBeChecked()
    await expect(page.getByText('1990年代', { exact: true })).toBeVisible()
    await expect(page.getByLabel('生まれた年代')).toHaveCount(0)

    const profileSettings = page.locator('.profile-settings')
    await page.getByLabel('ニックネーム').fill('ひより更新')
    await profileSettings.getByText('5〜9年', { exact: true }).click()
    await profileSettings.getByText('ナチュラル', { exact: true }).click()
    await profileSettings.getByText('ミニマル', { exact: true }).click()
    await profileSettings.getByText('男性', { exact: true }).click()
    await profileSettings.getByText('同性の参加者を希望する', { exact: true }).click()
    await page.getByRole('button', { name: '変更を保存する' }).click()

    await expect(page.getByRole('status')).toHaveText('プロフィールを更新しました。')
    await expect(page.locator('.user-chip')).toContainText('ひより更新')
    await page.reload()
    await expect(page.getByLabel('ニックネーム')).toHaveValue('ひより更新')
    await expect(page.getByLabel('5〜9年')).toBeChecked()
    await expect(page.getByLabel('ナチュラル')).not.toBeChecked()
    await expect(page.getByLabel('ノスタルジック')).toBeChecked()
    await expect(page.getByLabel('ミニマル')).toBeChecked()
    await expect(page.getByLabel('男性')).toBeChecked()
    await expect(page.getByLabel('同性の参加者を希望する')).toBeChecked()
    await expect(page.getByText('1990年代', { exact: true })).toBeVisible()
    await expect(page.getByLabel('生まれた年代')).toHaveCount(0)

    await page.setViewportSize({ width: 390, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    const mobileFormWidth = await page.locator('.profile-form').evaluate((form) => form.getBoundingClientRect().width)
    const mobileButtonWidth = await page.getByRole('button', { name: '変更を保存する' }).evaluate((button) => button.getBoundingClientRect().width)
    expect(Math.abs(mobileFormWidth - mobileButtonWidth)).toBeLessThanOrEqual(1)
  })

  test('通知の未読・既読と登録抹消後のlogoutを確認できる', async ({ page }) => {
    await loginAs(page, 'user-hiyori')
    await page.goto('/notifications')
    await expect(page.locator('.notification-card.unread')).toHaveCount(2)
    await page.locator('.notification-card').first().click()
    await expect(page.locator('.notification-card.unread')).toHaveCount(1)
    await page.getByRole('button', { name: 'すべて既読にする' }).click()
    await expect(page.locator('.notification-card.unread')).toHaveCount(0)

    await page.goto('/settings')
    await page.getByLabel('確認のため「Koselig」と入力').fill('Koselig')
    await page.getByRole('button', { name: 'Koseligの登録を抹消する' }).click()
    await expect(page).toHaveURL(/\/login$/)
    expect((await (await page.request.get('/api/me')).json()).user).toBeNull()
  })

  test('別イベント参加者は当日情報へ越権アクセスできない', async ({ page }) => {
    await loginAs(page, 'user-outlier')
    await page.goto('/events/event-route')
    await expect(page.getByText('日程が見つかりません')).toBeVisible()
    await expect(page.getByRole('heading', { name: '集合場所' })).toHaveCount(0)
  })
})
