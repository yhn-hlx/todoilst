import axios from 'axios'
import type {
  Balance,
  Conversation,
  ConversationDetail,
  ModelId,
  TokenResponse,
  User,
} from '../types'

const TOKEN_KEY = 'jn_access_token'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY)
}

export const api = axios.create({
  baseURL: '/api',
  timeout: 15000,
})

api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      error.config?.url !== '/auth/login' &&
      window.location.pathname !== '/login' &&
      window.location.pathname !== '/register'
    ) {
      clearToken()
      window.location.href = '/login'
    }
    return Promise.reject(error)
  },
)

export function getErrorMessage(error: unknown, fallback = '请求失败，请稍后重试'): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail
    if (typeof detail === 'string' && detail) return detail
    if (Array.isArray(detail)) {
      const text = detail
        .map((item) => (typeof item?.msg === 'string' ? item.msg : ''))
        .filter(Boolean)
        .join('；')
      if (text) return text
    }
    if (!error.response) return '网络错误，请检查后端服务是否启动'
    return fallback
  }
  if (error instanceof Error && error.message) return error.message
  return fallback
}

export const authApi = {
  register(username: string, password: string) {
    return api
      .post<TokenResponse>('/auth/register', { username, password })
      .then((res) => res.data)
  },
  login(username: string, password: string) {
    return api
      .post<TokenResponse>('/auth/login', { username, password })
      .then((res) => res.data)
  },
  me() {
    return api.get<User>('/auth/me').then((res) => res.data)
  },
}

export const conversationApi = {
  list() {
    return api.get<Conversation[]>('/conversations').then((res) => res.data)
  },
  create(title?: string) {
    return api
      .post<Conversation>('/conversations', title ? { title } : {})
      .then((res) => res.data)
  },
  get(id: number) {
    return api.get<ConversationDetail>(`/conversations/${id}`).then((res) => res.data)
  },
  rename(id: number, title: string) {
    return api
      .patch<Conversation>(`/conversations/${id}`, { title })
      .then((res) => res.data)
  },
  remove(id: number) {
    return api.delete(`/conversations/${id}`)
  },
}

export const userApi = {
  setApiKey(apiKey: string) {
    return api
      .put<{ has_api_key: boolean }>('/user/api-key', { api_key: apiKey })
      .then((res) => res.data)
  },
  clearApiKey() {
    return api.delete<{ has_api_key: boolean }>('/user/api-key').then((res) => res.data)
  },
  balance() {
    return api.get<Balance>('/user/balance').then((res) => res.data)
  },
}

export interface StreamPayload {
  content: string
  model: ModelId
  thinking: boolean
  web_search: boolean
}

export interface RegeneratePayload {
  model: ModelId
  thinking: boolean
  web_search: boolean
}

export interface StreamCallbacks {
  onReasoning?: (delta: string) => void
  onContent?: (delta: string) => void
  onSearch?: (calls: unknown[]) => void
  onTitle?: (title: string) => void
  onDone?: (data: {
    conversation_id: number
    message_id: number | null
    title: string
    annotations: unknown[]
  }) => void
  onError?: (message: string) => void
}

function dispatchEvent(block: string, callbacks: StreamCallbacks): void {
  let eventName = 'message'
  const dataLines: string[] = []
  for (const rawLine of block.split('\n')) {
    const line = rawLine.replace(/\r$/, '')
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim()
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart())
    }
  }
  if (dataLines.length === 0) return
  let data: unknown
  try {
    data = JSON.parse(dataLines.join('\n'))
  } catch {
    return
  }
  const payload = data as Record<string, unknown>
  switch (eventName) {
    case 'reasoning':
      if (typeof payload.delta === 'string') callbacks.onReasoning?.(payload.delta)
      break
    case 'content':
      if (typeof payload.delta === 'string') callbacks.onContent?.(payload.delta)
      break
    case 'search':
      if (Array.isArray(payload.calls)) callbacks.onSearch?.(payload.calls)
      break
    case 'title':
      if (typeof payload.title === 'string') callbacks.onTitle?.(payload.title)
      break
    case 'done':
      callbacks.onDone?.({
        conversation_id: Number(payload.conversation_id),
        message_id:
          payload.message_id === null || payload.message_id === undefined
            ? null
            : Number(payload.message_id),
        title: typeof payload.title === 'string' ? payload.title : '',
        annotations: Array.isArray(payload.annotations) ? payload.annotations : [],
      })
      break
    case 'error':
      callbacks.onError?.(
        typeof payload.message === 'string' ? payload.message : '对话发生错误',
      )
      break
    default:
      break
  }
}

export async function streamRequest(
  path: string,
  body: unknown,
  callbacks: StreamCallbacks,
  signal: AbortSignal,
): Promise<void> {
  const token = getToken()
  const response = await fetch(`/api${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal,
  })

  if (!response.ok) {
    let message = `请求失败（HTTP ${response.status}）`
    try {
      const data = await response.json()
      if (typeof data?.detail === 'string') message = data.detail
    } catch {
      // ignore
    }
    if (response.status === 401) {
      clearToken()
      window.location.href = '/login'
    }
    throw new Error(message)
  }
  if (!response.body) {
    throw new Error('当前浏览器不支持流式响应')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let boundary = buffer.indexOf('\n\n')
    while (boundary !== -1) {
      const block = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 2)
      if (block.trim()) dispatchEvent(block, callbacks)
      boundary = buffer.indexOf('\n\n')
    }
  }
  buffer += decoder.decode()
  if (buffer.trim()) dispatchEvent(buffer, callbacks)
}
