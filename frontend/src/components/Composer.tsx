import { useEffect, useRef, type KeyboardEvent } from 'react'
import { Brain, Globe, Send, Square } from 'lucide-react'
import type { ModelId } from '../types'

interface ComposerProps {
  input: string
  onInputChange: (value: string) => void
  thinking: boolean
  onToggleThinking: () => void
  webSearch: boolean
  onToggleWebSearch: () => void
  model: ModelId
  onModelChange: (model: ModelId) => void
  streaming: boolean
  onSend: () => void
  onStop: () => void
}

const MODELS: { value: ModelId; label: string }[] = [
  { value: 'deepseek-flash', label: 'DeepSeek-V4.1-Flash' },
  { value: 'deepseek-v4-pro', label: 'DeepSeek-V4 Pro' },
]

export default function Composer({
  input,
  onInputChange,
  thinking,
  onToggleThinking,
  webSearch,
  onToggleWebSearch,
  model,
  onModelChange,
  streaming,
  onSend,
  onStop,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`
  }, [input])

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()
      if (!streaming) onSend()
    }
  }

  return (
    <div className="composer-wrap">
      <div className="composer">
        <textarea
          ref={textareaRef}
          className="composer-input"
          placeholder="给 DeepSeek 发送消息"
          value={input}
          rows={1}
          onChange={(event) => onInputChange(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={streaming}
        />
        <div className="composer-toolbar">
          <div className="composer-chips">
            <button
              type="button"
              className={`chip${thinking ? ' active' : ''}`}
              onClick={onToggleThinking}
            >
              <Brain size={14} />
              <span>深度思考</span>
            </button>
            <button
              type="button"
              className={`chip${webSearch ? ' active' : ''}`}
              onClick={onToggleWebSearch}
            >
              <Globe size={14} />
              <span>联网搜索</span>
            </button>
          </div>
          <div className="composer-right">
            <select
              className="model-select"
              value={model}
              onChange={(event) => onModelChange(event.target.value as ModelId)}
              aria-label="选择模型"
            >
              {MODELS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            {streaming ? (
              <button
                type="button"
                className="send-btn stop"
                title="停止生成"
                onClick={onStop}
              >
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                className="send-btn"
                title="发送"
                disabled={!input.trim()}
                onClick={onSend}
              >
                <Send size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
