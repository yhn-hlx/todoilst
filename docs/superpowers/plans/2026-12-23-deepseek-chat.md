# DeepSeek 聊天应用实施计划

> **For agentic workers:** 按任务顺序执行，每步完成后验证再继续。

**Goal:** 在 `jn` 脚手架上实现完整的仿 DeepSeek 聊天应用（登录注册、会话管理、SSE 流式对话、深度思考、联网搜索、Markdown 渲染、模型切换、API Key 与余额）。

**Architecture:** 后端 FastAPI + SQLAlchemy 2 + MySQL，JWT 鉴权，服务端代理 DeepSeek 官方 Chat Completions SSE 并持久化消息；前端 React + Vite + TS + axios + fetch 流式解析，Nginx/Vite 代理 `/api`。

**Tech Stack:** FastAPI、SQLAlchemy 2、PyMySQL、Alembic、PyJWT、bcrypt、cryptography、httpx、pytest；React 19、TypeScript、react-router-dom、react-markdown、remark-gfm、rehype-highlight、axios、lucide-react。

**Spec:** `docs/superpowers/specs/2026-12-23-deepseek-chat-design.md`

## Global Constraints

- 模型：`deepseek-flash`（UI 显示 DeepSeek-V4.1-Flash）、`deepseek-v4-pro`（UI 显示 DeepSeek-V4 Pro）
- 深度思考用 `thinking: {"type": "enabled" | "disabled"}`；联网搜索用 `tools: [{"type": "deepseek_web_search"}]`
- 携带 `tools` 时历史 assistant 消息必须回传 `reasoning_content` 与 `server_tool_calls`
- API Key 采用「用户自填 + 服务端兜底」，登录账号为用户名 + 密码
- 后端开发端口 8001，前端 5173，MySQL 3306

## Review Focus

- 数据库不可用时 `/api/health` 应为 503 而非 500
- 用户 A 不能读写/删除用户 B 的会话与消息（按 user_id 隔离返回 404）
- 流式响应中客户端中止生成时应保存已生成的部分内容
- 上游 DeepSeek 返回 4xx/5xx 时应通过 SSE `error` 事件反馈，而不是抛裸 500
- 历史消息带工具调用时的回传字段完整，否则 DeepSeek 返回 400
- 未配置 API Key 时应返回 400 并提示在界面设置

---

### Task 1: 数据模型与迁移

**Files:** Create `backend/app/models/{user,conversation,message}.py`、`backend/alembic/versions/*`

- [x] `users`（username 唯一、password_hash、api_key_encrypted）、`conversations`、`messages`（含 `reasoning_content`、`server_tool_calls`、`annotations` JSON）
- [x] 配置 Alembic 读取 `settings.database_url`，生成并执行迁移

### Task 2: 认证与用户 API Key / 余额

**Files:** `backend/app/core/security.py`、`backend/app/api/{deps,routes/auth,routes/user}.py`、`backend/app/schemas/{auth,user}.py`

- [x] `POST /api/auth/register`、`POST /api/auth/login`、`GET /api/auth/me`（JWT HS256、bcrypt）
- [x] `PUT/DELETE /api/user/api-key`：Fernet 加密存储，未设置时回退 `settings.deepseek_api_key`
- [x] `GET /api/user/balance`：调用 DeepSeek `/user/balance`
- [x] 测试覆盖注册/登录/重复用户名/参数校验/密钥加密与余额

### Task 3: 会话管理

**Files:** `backend/app/api/routes/conversations.py`、`backend/app/schemas/conversation.py`

- [x] 会话列表、新建、详情（含消息）、重命名、删除；全部校验归属
- [x] 测试覆盖 CRUD、空标题校验、跨用户隔离

### Task 4: SSE 流式对话与重新生成

**Files:** `backend/app/services/deepseek.py`、`backend/app/api/routes/chat.py`、`backend/app/schemas/chat.py`

- [x] `POST /api/conversations/{id}/messages` 调用 DeepSeek 流式接口并转换为 `reasoning` / `content` / `search` / `title` / `done` / `error` 事件
- [x] `POST /api/conversations/{id}/regenerate` 删除最后一条 assistant 消息后重新生成
- [x] 流结束/中止时持久化 assistant 消息、思考内容、引用与工具调用；首次对话自动标题（回退为截断的首条用户消息）
- [x] 测试用 monkeypatch 模拟 `stream_chat`，覆盖事件、持久化、历史回传、错误事件、重新生成、隔离

### Task 5: 前端认证与整体布局

**Files:** `frontend/src/context/AuthContext.tsx`、`frontend/src/pages/AuthPage.tsx`、`frontend/src/App.tsx`、`frontend/src/api/client.ts`

- [x] 登录/注册页、受保护路由、token 持久化与 401 处理
- [x] axios 常规请求与 `streamRequest`（fetch + ReadableStream 解析 SSE）

### Task 6: 聊天界面组件

**Files:** `frontend/src/pages/ChatPage.tsx`、`frontend/src/components/{Sidebar,MessageItem,Markdown,Composer,ApiKeyModal}.tsx`、`frontend/src/App.css`

- [x] 侧边栏：新建对话、会话列表、行内重命名、删除、余额、更换 API Key、退出
- [x] 消息区：Markdown 流式渲染、深度思考折叠块、联网搜索标记与参考来源、复制、重新生成
- [x] 输入区：深度思考/联网搜索开关、模型下拉、发送/停止（AbortController）
- [x] 修复路由缺少 `<BrowserRouter>` 导致的白屏问题

### Task 7: 端到端验证

- [x] 后端 `uv run pytest -q`：22 passed
- [x] 前端 `pnpm build`、`pnpm lint` 通过
- [x] 通过前端代理与 API 冒烟测试注册、登录、会话 CRUD、余额提示
- [x] 无头浏览器验证未登录跳转、登录页与聊天页渲染无控制台报错
- [ ] 使用真实 DeepSeek API Key 联调线上流式对话（等待用户配置 Key 后验证）
