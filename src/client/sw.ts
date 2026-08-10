/// <reference lib="webworker" />

import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision?: string }> }

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

self.addEventListener('push', (event: PushEvent) => {
  let notificationId: string | undefined
  try {
    notificationId = (event.data?.json() as { notificationId?: string } | undefined)?.notificationId
  } catch {
    notificationId = undefined
  }
  event.waitUntil(
    self.registration.showNotification('Koselig', {
      body: 'Koseligに新しいお知らせがあります。',
      icon: '/koselig-mark.svg',
      badge: '/koselig-mark.svg',
      data: { url: '/notifications', notificationId },
    }),
  )
})

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url ?? '/notifications', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const existing = clients.find((client) => 'focus' in client) as WindowClient | undefined
      if (existing) {
        await existing.navigate(url)
        return existing.focus()
      }
      return self.clients.openWindow(url)
    }),
  )
})
