export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message)
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const response = await fetch(path, { ...init, headers, credentials: 'same-origin' })
  const type = response.headers.get('content-type') ?? ''
  const body: any = type.includes('application/json') ? await response.json() : null
  if (!response.ok) {
    throw new ApiError(body?.error?.message ?? '処理を完了できませんでした', body?.error?.code ?? 'unknown', response.status)
  }
  return body as T
}

export function jsonBody(value: unknown): Pick<RequestInit, 'body'> {
  return { body: JSON.stringify(value) }
}
