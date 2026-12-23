import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { getErrorMessage, userApi } from '../api/client'

interface ApiKeyModalProps {
  open: boolean
  hasApiKey: boolean
  onUpdated: (hasApiKey: boolean) => void
  onClose: () => void
}

export default function ApiKeyModal({
  open,
  hasApiKey,
  onUpdated,
  onClose,
}: ApiKeyModalProps) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setValue('')
      setError(null)
      setBusy(false)
    }
  }, [open])

  if (!open) return null

  const handleSave = async () => {
    const apiKey = value.trim()
    if (!apiKey) {
      setError('请输入 API Key')
      return
    }
    if (apiKey.length < 8) {
      setError('API Key 格式不正确')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await userApi.setApiKey(apiKey)
      onUpdated(true)
      onClose()
    } catch (err) {
      setError(getErrorMessage(err, '保存失败'))
    } finally {
      setBusy(false)
    }
  }

  const handleClear = async () => {
    setBusy(true)
    setError(null)
    try {
      await userApi.clearApiKey()
      onUpdated(false)
      onClose()
    } catch (err) {
      setError(getErrorMessage(err, '清除失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <h3>更换 API Key</h3>
          <button type="button" className="icon-btn" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </div>
        <p className="modal-desc">
          你的 DeepSeek API Key 将加密保存在服务器，仅用于以你的身份调用 DeepSeek。
          未填写时使用服务端默认 Key。
        </p>
        <input
          type="password"
          className="modal-input"
          placeholder="sk-..."
          value={value}
          autoFocus
          autoComplete="off"
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') handleSave()
          }}
        />
        {hasApiKey && !value && (
          <p className="modal-hint">当前已保存 API Key，留空可直接清除。</p>
        )}
        {error && <p className="modal-error">{error}</p>}
        <div className="modal-actions">
          {hasApiKey && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={handleClear}
            >
              清除 Key
            </button>
          )}
          <div className="modal-actions-right">
            <button type="button" className="btn" disabled={busy} onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={handleSave}
            >
              {busy ? '保存中...' : '保存'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
