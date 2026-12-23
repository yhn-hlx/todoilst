import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import {
  conversationApi,
  getErrorMessage,
  streamRequest,
  userApi,
  type RegeneratePayload,
  type StreamCallbacks,
  type StreamPayload,
} from '../api/client'
import ApiKeyModal from '../components/ApiKeyModal'
import Composer from '../components/Composer'
import MessageItem from '../components/MessageItem'
import Sidebar from '../components/Sidebar'
import { useAuth } from '../context/AuthContext'
import type {
  Balance,
  Conversation,
  Message,
  ModelId,
  UrlCitation,
} from '../types'

function countSearchCalls(calls: unknown[]): number {
  let count = 0
  for (const step of calls) {
    const item = step as { calls?: unknown[] } | null
    if (Array.isArray(item?.calls)) count += item.calls.length
  }
  return count || 1
}

export default function ChatPage() {
  const { user, updateUser, logout } = useAuth()
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const [input, setInput] = useState('')
  const [thinking, setThinking] = useState(false)
  const [webSearch, setWebSearch] = useState(false)
  const [model, setModel] = useState<ModelId>('deepseek-flash')
  const [balance, setBalance] = useState<Balance | null>(null)
  const [balanceLoading, setBalanceLoading] = useState(false)
  const [balanceError, setBalanceError] = useState<string | null>(null)
  const [apiKeyOpen, setApiKeyOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const abortRef = useRef<AbortController | null>(null)
  const activeIdRef = useRef<number | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const toastTimerRef = useRef<number | null>(null)

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000)
  }, [])

  const fetchBalance = useCallback(async (hasApiKey: boolean) => {
    if (!hasApiKey) {
      setBalance(null)
      setBalanceError(null)
      setBalanceLoading(false)
      return
    }
    setBalanceLoading(true)
    setBalanceError(null)
    try {
      const data = await userApi.balance()
      setBalance(data)
    } catch (error) {
      setBalance(null)
      setBalanceError(getErrorMessage(error, '余额查询失败'))
    } finally {
      setBalanceLoading(false)
    }
  }, [])

  const selectConversation = useCallback(
    async (id: number) => {
      if (id === activeIdRef.current) return
      if (abortRef.current) {
        abortRef.current.abort()
        abortRef.current = null
        setStreaming(false)
      }
      activeIdRef.current = id
      setActiveId(id)
      setInput('')
      setMessages([])
      setLoadingMessages(true)
      try {
        const detail = await conversationApi.get(id)
        if (activeIdRef.current !== id) return
        setMessages(detail.messages)
      } catch (error) {
        if (activeIdRef.current === id) {
          showToast(getErrorMessage(error, '加载会话失败'))
        }
      } finally {
        if (activeIdRef.current === id) {
          setLoadingMessages(false)
        }
      }
    },
    [showToast],
  )

  useEffect(() => {
    let cancelled = false
    conversationApi
      .list()
      .then((list) => {
        if (cancelled) return
        setConversations(list)
        if (list.length > 0 && activeIdRef.current === null) {
          void selectConversation(list[0].id)
        }
      })
      .catch((error) => {
        if (!cancelled) showToast(getErrorMessage(error, '加载会话列表失败'))
      })
    return () => {
      cancelled = true
    }
  }, [selectConversation, showToast])

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect
    void fetchBalance(Boolean(user?.has_api_key))
  }, [fetchBalance, user?.has_api_key])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, loadingMessages])

  const activeConversation = conversations.find((item) => item.id === activeId)
  useEffect(() => {
    document.title = activeConversation
      ? `${activeConversation.title} - DeepSeek`
      : 'DeepSeek 对话'
  }, [activeConversation])

  const beginStream = useCallback(
    async (
      path: string,
      body: StreamPayload | RegeneratePayload,
      tempId: string,
    ) => {
      const controller = new AbortController()
      abortRef.current = controller
      setStreaming(true)

      const updateMessage = (
        updater: (message: Message) => Message,
      ) => {
        setMessages((prev) =>
          prev.map((item) => (item.id === tempId ? updater(item) : item)),
        )
      }

      const callbacks: StreamCallbacks = {
        onReasoning: (delta) => {
          updateMessage((item) => ({
            ...item,
            reasoning_content: (item.reasoning_content ?? '') + delta,
          }))
        },
        onContent: (delta) => {
          updateMessage((item) => ({
            ...item,
            content: item.content + delta,
          }))
        },
        onSearch: (calls) => {
          updateMessage((item) => ({
            ...item,
            search_calls: (item.search_calls ?? 0) + countSearchCalls(calls),
          }))
        },
        onTitle: (title) => {
          const conversationId = activeIdRef.current
          if (conversationId === null) return
          setConversations((prev) =>
            prev.map((item) =>
              item.id === conversationId ? { ...item, title } : item,
            ),
          )
        },
        onDone: (data) => {
          updateMessage((item) => ({
            ...item,
            id: data.message_id ?? item.id,
            annotations: data.annotations as UrlCitation[],
            streaming: false,
          }))
          setConversations((prev) => {
            const target = prev.find((item) => item.id === data.conversation_id)
            if (!target) return prev
            const rest = prev.filter(
              (item) => item.id !== data.conversation_id,
            )
            return [
              {
                ...target,
                title: data.title || target.title,
                updated_at: new Date().toISOString(),
              },
              ...rest,
            ]
          })
        },
        onError: (message) => {
          updateMessage((item) => ({
            ...item,
            streaming: false,
            error: message,
          }))
        },
      }

      try {
        await streamRequest(path, body, callbacks, controller.signal)
        updateMessage((item) => ({ ...item, streaming: false }))
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          setMessages((prev) =>
            prev.filter(
              (item) =>
                !(
                  item.id === tempId &&
                  !item.content &&
                  !item.reasoning_content &&
                  !item.error
                ),
            ),
          )
        } else {
          const message = getErrorMessage(error, '发送失败')
          updateMessage((item) => ({
            ...item,
            streaming: false,
            error: message,
          }))
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null
          setStreaming(false)
        }
      }
    },
    [],
  )

  const handleNewConversation = async () => {
    if (streaming && abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
      setStreaming(false)
    }
    try {
      const conversation = await conversationApi.create()
      setConversations((prev) => [conversation, ...prev])
      activeIdRef.current = conversation.id
      setActiveId(conversation.id)
      setMessages([])
      setInput('')
    } catch (error) {
      showToast(getErrorMessage(error, '新建会话失败'))
    }
  }

  const handleRenameConversation = async (id: number, title: string) => {
    try {
      const updated = await conversationApi.rename(id, title)
      setConversations((prev) =>
        prev.map((item) => (item.id === id ? updated : item)),
      )
    } catch (error) {
      showToast(getErrorMessage(error, '重命名失败'))
    }
  }

  const handleDeleteConversation = async (id: number) => {
    const target = conversations.find((item) => item.id === id)
    if (!window.confirm(`确定删除会话「${target?.title ?? ''}」吗？`)) return
    try {
      await conversationApi.remove(id)
      const remaining = conversations.filter((item) => item.id !== id)
      setConversations(remaining)
      if (activeIdRef.current === id) {
        if (abortRef.current) {
          abortRef.current.abort()
          abortRef.current = null
          setStreaming(false)
        }
        activeIdRef.current = null
        setActiveId(null)
        setMessages([])
        setLoadingMessages(false)
        if (remaining.length > 0) {
          void selectConversation(remaining[0].id)
        }
      }
    } catch (error) {
      showToast(getErrorMessage(error, '删除失败'))
    }
  }

  const handleSend = async () => {
    const content = input.trim()
    if (!content || streaming) return

    let conversationId = activeIdRef.current
    if (conversationId === null) {
      try {
        const conversation = await conversationApi.create()
        setConversations((prev) => [conversation, ...prev])
        conversationId = conversation.id
        activeIdRef.current = conversationId
        setActiveId(conversationId)
      } catch (error) {
        showToast(getErrorMessage(error, '新建会话失败'))
        return
      }
    }

    const timestamp = Date.now()
    const userMessage: Message = {
      id: `local-user-${timestamp}`,
      role: 'user',
      content,
    }
    const tempId = `local-assistant-${timestamp}`
    const assistantMessage: Message = {
      id: tempId,
      role: 'assistant',
      content: '',
      reasoning_content: '',
      streaming: true,
      model,
    }
    setMessages((prev) => [...prev, userMessage, assistantMessage])
    setInput('')

    await beginStream(
      `/conversations/${conversationId}/messages`,
      { content, model, thinking, web_search: webSearch },
      tempId,
    )
  }

  const handleRegenerate = async () => {
    const conversationId = activeIdRef.current
    if (conversationId === null || streaming) return
    let lastUserIndex = -1
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].role === 'user') {
        lastUserIndex = index
        break
      }
    }
    if (lastUserIndex === -1) return

    const trimmed = messages.slice(0, lastUserIndex + 1)
    const tempId = `local-assistant-${Date.now()}`
    const assistantMessage: Message = {
      id: tempId,
      role: 'assistant',
      content: '',
      reasoning_content: '',
      streaming: true,
      model,
    }
    setMessages([...trimmed, assistantMessage])

    await beginStream(
      `/conversations/${conversationId}/regenerate`,
      { model, thinking, web_search: webSearch },
      tempId,
    )
  }

  const handleStop = () => {
    abortRef.current?.abort()
  }

  const handleApiKeyUpdated = (hasApiKey: boolean) => {
    updateUser({ has_api_key: hasApiKey })
    void fetchBalance(hasApiKey)
  }

  const handleLogout = () => {
    abortRef.current?.abort()
    logout()
  }

  if (!user) return null

  return (
    <div className="chat-layout">
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        username={user.username}
        hasApiKey={user.has_api_key}
        balance={balance}
        balanceLoading={balanceLoading}
        balanceError={balanceError}
        onSelect={(id) => void selectConversation(id)}
        onNew={() => void handleNewConversation()}
        onRename={(id, title) => void handleRenameConversation(id, title)}
        onDelete={(id) => void handleDeleteConversation(id)}
        onChangeApiKey={() => setApiKeyOpen(true)}
        onLogout={handleLogout}
      />

      <main className="chat-main">
        <div className="messages-scroll">
          <div className="messages-inner">
            {loadingMessages ? (
              <div className="chat-loading">
                <Loader2 size={18} className="spin" />
                <span>加载中...</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="welcome">
                <div className="welcome-logo">DeepSeek</div>
                <h1>有什么可以帮你？</h1>
                <p>
                  支持深度思考、联网搜索与 Markdown 流式渲染，在下方输入消息开始对话。
                </p>
              </div>
            ) : (
              messages.map((message, index) => {
                const isLastAssistant =
                  message.role === 'assistant' &&
                  index === messages.length - 1 &&
                  !message.streaming &&
                  !streaming &&
                  messages.some((item) => item.role === 'user')
                return (
                  <MessageItem
                    key={message.id}
                    message={message}
                    canRegenerate={isLastAssistant}
                    onRegenerate={() => void handleRegenerate()}
                  />
                )
              })
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        <Composer
          input={input}
          onInputChange={setInput}
          thinking={thinking}
          onToggleThinking={() => setThinking((value) => !value)}
          webSearch={webSearch}
          onToggleWebSearch={() => setWebSearch((value) => !value)}
          model={model}
          onModelChange={setModel}
          streaming={streaming}
          onSend={() => void handleSend()}
          onStop={handleStop}
        />
      </main>

      {apiKeyOpen && (
        <ApiKeyModal
          hasApiKey={user.has_api_key}
          onUpdated={handleApiKeyUpdated}
          onClose={() => setApiKeyOpen(false)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
