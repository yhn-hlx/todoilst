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

- `frontend/` React 前端（开发端口 5173；Docker 中由 Nginx 提供，端口 80）
- `backend/` FastAPI 后端（开发端口 8001；Docker 内部端口 8000）
- `docker-compose.yml` MySQL + 后端 + 前端全栈容器编排
- `docs/superpowers/` 设计文档与实施计划

## Docker 一键部署（生产方式）

```bash
cp .env.example .env          # 按需修改 SECRET_KEY、DEEPSEEK_API_KEY、FRONTEND_PORT
docker compose up -d --build  # 构建并启动 mysql、backend、frontend
```

访问 http://localhost （若设置了 `FRONTEND_PORT` 则为对应端口）。

- 前端 Nginx 容器同时托管构建后的静态资源，并把 `/api/` 反向代理到后端容器（SSE 已关闭缓冲）
- 后端容器启动时自动执行 `alembic upgrade head`，依赖 MySQL 健康检查通过后启动
- 容器：`jn-mysql`、`jn-backend`、`jn-frontend`
- 查看日志/状态：`docker compose logs -f`、`docker compose ps`
- 停止：`docker compose down`（数据保存在命名卷 `jn_jn_mysql_data`）

若构建环境无法直接访问 npm 源，可通过构建参数指定代理，例如：

```bash
docker compose build \
  --build-arg HTTP_PROXY=http://host:port \
  --build-arg HTTPS_PROXY=http://host:port
```

前端 Dockerfile 默认使用 `https://registry.npmmirror.com` 作为 npm 源，可用 `--build-arg NPM_REGISTRY=https://registry.npmjs.org` 覆盖。

若容器运行时无法直连 DeepSeek API（`Network is unreachable` 或超时），请在根目录 `.env` 中配置 `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY`（Docker Desktop 环境一般使用 `http://http.docker.internal:3128`），然后 `docker compose up -d backend` 重建后端容器。

## 本地开发启动

### 1. 数据库

```bash
docker compose up -d mysql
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
