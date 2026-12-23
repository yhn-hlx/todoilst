import { useState } from 'react'
import { Brain, Check, Copy, Globe, RefreshCw } from 'lucide-react'
import type { Message } from '../types'
import Markdown from './Markdown'

interface MessageItemProps {
  message: Message
  canRegenerate: boolean
  onRegenerate: () => void
}

interface Citation {
  url: string
  title: string
}

function extractCitations(message: Message): Citation[] {
  const result: Citation[] = []
  const seen = new Set<string>()
  for (const annotation of message.annotations ?? []) {
    const citation = annotation?.url_citation
    if (!citation?.url) continue
    if (seen.has(citation.url)) continue
    seen.add(citation.url)
    result.push({ url: citation.url, title: citation.title || citation.url })
  }
  return result
}

export default function MessageItem({
  message,
  canRegenerate,
  onRegenerate,
}: MessageItemProps) {
  const [copied, setCopied] = useState(false)

  if (message.role === 'user') {
    return (
      <div className="message user-message">
        <div className="user-bubble">{message.content}</div>
      </div>
    )
  }

  const citations = extractCitations(message)
  const hasReasoning = Boolean(message.reasoning_content)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="message assistant-message">
      {hasReasoning && (
        <details
          className="reasoning-block"
          open={Boolean(message.streaming) && !message.content}
        >
          <summary>
            <Brain size={14} />
            <span>
              {message.streaming && !message.content ? '深度思考中…' : '已深度思考'}
            </span>
          </summary>
          <div className="reasoning-text">{message.reasoning_content}</div>
        </details>
      )}

      {Boolean(message.search_calls) && (
        <div className="search-badge">
          <Globe size={13} />
          <span>已联网搜索 {message.search_calls} 次</span>
        </div>
      )}

      {message.content && <Markdown content={message.content} />}

      {message.streaming && (
        <div className="streaming-indicator">
          {!message.content && !hasReasoning && <span>正在思考</span>}
          <span className="typing-cursor" />
        </div>
      )}

      {message.error && <div className="message-error">{message.error}</div>}

      {citations.length > 0 && (
        <div className="citations">
          <div className="citations-title">参考来源</div>
          <ol>
            {citations.map((citation) => (
              <li key={citation.url}>
                <a href={citation.url} target="_blank" rel="noreferrer">
                  {citation.title}
                </a>
              </li>
            ))}
          </ol>
        </div>
      )}

      {!message.streaming && message.content && (
        <div className="message-actions">
          <button type="button" onClick={handleCopy}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? '已复制' : '复制'}</span>
          </button>
          {canRegenerate && (
            <button type="button" onClick={onRegenerate}>
              <RefreshCw size={14} />
              <span>重新生成</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
