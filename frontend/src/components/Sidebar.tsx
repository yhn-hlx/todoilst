import { useState, type KeyboardEvent } from 'react'
import { KeyRound, LogOut, Pencil, Plus, Trash2 } from 'lucide-react'
import type { Balance, Conversation } from '../types'

interface SidebarProps {
  conversations: Conversation[]
  activeId: number | null
  username: string
  hasApiKey: boolean
  balance: Balance | null
  balanceLoading: boolean
  balanceError: string | null
  onSelect: (id: number) => void
  onNew: () => void
  onRename: (id: number, title: string) => void
  onDelete: (id: number) => void
  onChangeApiKey: () => void
  onLogout: () => void
}

function formatBalance(balance: Balance): string {
  const info =
    balance.balance_infos.find((item) => item.currency === 'CNY') ??
    balance.balance_infos[0]
  if (!info) return '—'
  return `${info.currency} ${info.total_balance}`
}

export default function Sidebar({
  conversations,
  activeId,
  username,
  hasApiKey,
  balance,
  balanceLoading,
  balanceError,
  onSelect,
  onNew,
  onRename,
  onDelete,
  onChangeApiKey,
  onLogout,
}: SidebarProps) {
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editTitle, setEditTitle] = useState('')

  const startRename = (conversation: Conversation) => {
    setEditingId(conversation.id)
    setEditTitle(conversation.title)
  }

  const commitRename = (conversation: Conversation) => {
    const next = editTitle.trim()
    setEditingId(null)
    if (!next || next === conversation.title) return
    onRename(conversation.id, next)
  }

  const handleEditKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    conversation: Conversation,
  ) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      commitRename(conversation)
    } else if (event.key === 'Escape') {
      setEditingId(null)
    }
  }

  let balanceText = '—'
  if (!hasApiKey) {
    balanceText = '未设置 API Key'
  } else if (balanceLoading) {
    balanceText = '查询中...'
  } else if (balanceError) {
    balanceText = '余额查询失败'
  } else if (balance) {
    balanceText = formatBalance(balance)
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <button type="button" className="new-chat-btn" onClick={onNew}>
          <Plus size={16} />
          <span>新建对话</span>
        </button>
      </div>

      <nav className="conversation-list">
        {conversations.length === 0 && (
          <div className="conversation-empty">暂无会话</div>
        )}
        {conversations.map((conversation) => {
          const active = conversation.id === activeId
          const editing = conversation.id === editingId
          return (
            <div
              key={conversation.id}
              className={`conversation-item${active ? ' active' : ''}`}
              onClick={() => !editing && onSelect(conversation.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (!editing && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault()
                  onSelect(conversation.id)
                }
              }}
            >
              {editing ? (
                <input
                  className="conversation-rename-input"
                  value={editTitle}
                  autoFocus
                  maxLength={100}
                  onChange={(event) => setEditTitle(event.target.value)}
                  onFocus={(event) => event.currentTarget.select()}
                  onBlur={() => commitRename(conversation)}
                  onKeyDown={(event) => handleEditKeyDown(event, conversation)}
                  onClick={(event) => event.stopPropagation()}
                />
              ) : (
                <>
                  <span className="conversation-title" title={conversation.title}>
                    {conversation.title}
                  </span>
                  <span className="conversation-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      title="重命名"
                      onClick={(event) => {
                        event.stopPropagation()
                        startRename(conversation)
                      }}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger"
                      title="删除会话"
                      onClick={(event) => {
                        event.stopPropagation()
                        onDelete(conversation.id)
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </span>
                </>
              )}
            </div>
          )
        })}
      </nav>

      <div className="sidebar-footer">
        <div
          className="balance-row"
          title={balanceError ?? (balance?.is_available === false ? '账户余额不可用' : undefined)}
        >
          <span className="balance-label">余额：</span>
          <span className="balance-value">{balanceText}</span>
        </div>
        <button type="button" className="api-key-btn" onClick={onChangeApiKey}>
          <KeyRound size={13} />
          <span>更换 API Key</span>
        </button>
        <div className="user-row">
          <span className="user-name" title={username}>
            {username}
          </span>
          <button type="button" className="logout-btn" onClick={onLogout}>
            <LogOut size={13} />
            <span>退出</span>
          </button>
        </div>
      </div>
    </aside>
  )
}
