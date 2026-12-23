export interface User {
  id: number
  username: string
  has_api_key: boolean
}

export interface TokenResponse {
  access_token: string
  token_type: string
  user: User
}

export interface Conversation {
  id: number
  title: string
  created_at: string
  updated_at: string
}

export interface UrlCitation {
  type?: string
  url_citation?: {
    url: string
    title?: string
    start_index?: number
    end_index?: number
  }
}

export interface Message {
  id: number | string
  role: 'user' | 'assistant'
  content: string
  reasoning_content?: string | null
  annotations?: UrlCitation[] | null
  model?: string | null
  created_at?: string
  // 仅前端使用
  streaming?: boolean
  error?: string | null
  search_calls?: number
}

export interface ConversationDetail extends Conversation {
  messages: Message[]
}

export interface BalanceInfo {
  currency: string
  total_balance: string
  granted_balance?: string | null
  topped_up_balance?: string | null
}

export interface Balance {
  is_available: boolean
  balance_infos: BalanceInfo[]
}

export type ModelId = 'deepseek-flash' | 'deepseek-v4-pro'
