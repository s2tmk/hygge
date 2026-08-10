import { app } from './app'
import { ensureSchedule, nowMs } from './db'
import { runJobs } from './jobs'
import type { Bindings } from './types'

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Bindings, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        const now = await nowMs(env)
        await ensureSchedule(env, now)
        const summary = await runJobs(env, now)
        console.log(JSON.stringify({ kind: 'scheduled', now, ...summary }))
      })(),
    )
  },
}
