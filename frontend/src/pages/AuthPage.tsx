import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { getErrorMessage } from '../api/client'
import { useAuth } from '../context/AuthContext'

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, login, register } = useAuth()
  const navigate = useNavigate()
  const isRegister = mode === 'register'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (user) {
    return <Navigate to="/" replace />
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const name = username.trim()
    if (!name || !password) {
      setError('请输入用户名和密码')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      if (isRegister) {
        await register(name, password)
      } else {
        await login(name, password)
      }
      navigate('/', { replace: true })
    } catch (err) {
      setError(getErrorMessage(err, isRegister ? '注册失败' : '登录失败'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">DeepSeek</div>
        <h1>{isRegister ? '创建账号' : '欢迎回来'}</h1>
        <p className="auth-subtitle">
          {isRegister ? '注册后即可开始与 DeepSeek 对话' : '登录后继续你的对话'}
        </p>
        <form onSubmit={handleSubmit} className="auth-form">
          <label className="field">
            <span>用户名</span>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder={isRegister ? '3-32 个字符' : '请输入用户名'}
              autoComplete="username"
              maxLength={32}
              autoFocus
            />
          </label>
          <label className="field">
            <span>密码</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={isRegister ? '6-64 个字符' : '请输入密码'}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              maxLength={64}
            />
          </label>
          {error && <div className="auth-error">{error}</div>}
          <button type="submit" className="auth-submit" disabled={submitting}>
            {submitting && <Loader2 size={16} className="spin" />}
            {isRegister ? '注册' : '登录'}
          </button>
        </form>
        <div className="auth-switch">
          {isRegister ? (
            <>
              已有账号？<Link to="/login">去登录</Link>
            </>
          ) : (
            <>
              还没有账号？<Link to="/register">立即注册</Link>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
