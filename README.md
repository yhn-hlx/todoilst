# jn

仿 DeepSeek 网页版对话应用：React（Vite + TypeScript）前端 + FastAPI 后端 + MySQL 8。

## 功能

- 用户名 + 密码注册登录（JWT）
- 会话管理：会话列表、新建、删除、重命名；首次对话自动生成标题（支持手动重命名覆盖）
- SSE 流式对话，支持深度思考（展示思考过程）、联网搜索（官方 `deepseek_web_search` 工具与引用来源）
- Markdown 流式渲染（GFM、代码高亮）、复制、重新生成、停止生成
- 模型切换：DeepSeek-V4.1-Flash（`deepseek-flash`）、DeepSeek-V4 Pro（`deepseek-v4-pro`）
- 每用户可保存自己的 DeepSeek API Key（后端 Fernet 加密存储），未设置时使用 `backend/.env` 中的 `DEEPSEEK_API_KEY`
- 侧边栏底部展示 DeepSeek 账户余额（`GET /user/balance`）

## 目录

- `frontend/` React 前端（开发端口 5173）
- `backend/` FastAPI 后端（端口 8001）
- `docker-compose.yml` MySQL 8.4 容器（`jn-mysql`，端口 3306）
- `docs/superpowers/` 设计文档与实施计划

## 启动

### 1. 数据库

```bash
docker compose up -d
```

### 2. 后端

```bash
cd backend
cp .env.example .env   # 按需填写 SECRET_KEY、DEEPSEEK_API_KEY
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8001
```

### 3. 前端

```bash
cd frontend
pnpm install
pnpm dev
```

访问 http://localhost:5173 ，注册账号后在左下角「更换 API Key」填写 DeepSeek API Key（或在 `backend/.env` 设置 `DEEPSEEK_API_KEY` 作为默认）。

## 测试

```bash
cd backend
uv run pytest -q
```

## 主要接口

- `POST /api/auth/register`、`POST /api/auth/login`、`GET /api/auth/me`
- `GET/POST /api/conversations`、`GET/PATCH/DELETE /api/conversations/{id}`
- `POST /api/conversations/{id}/messages`（SSE 流式）
- `POST /api/conversations/{id}/regenerate`（SSE 重新生成）
- `PUT/DELETE /api/user/api-key`、`GET /api/user/balance`
- `GET /api/health`
