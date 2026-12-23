# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 分支策略（必须遵守）

- `main`：受保护分支，**禁止直接修改文件、提交、合并或推送**。`main` 只保留初始基线。
- `dev`：集成分支，**禁止在 dev 上直接开发提交**；只接收 `feature/*` 合并进来的提交。
- `feature/*`：功能开发分支。**每个任务都必须从 `dev` 新建对应的 feature 分支**，在 feature 分支上开发、提交，完成后合并回 `dev`。
- 标准流程：
  ```bash
  # 1. 从 dev 新建 feature 分支开发
  git switch dev
  git switch -c feature/<任务名>
  # ... 在 feature 分支开发、测试、提交 ...

  # 2. 功能完成后合并回 dev
  git switch dev
  git merge --no-ff feature/<任务名>

  # 3. 推送 dev 到远程
  git push origin dev

  # 4. 在远程平台创建 PR：dev -> main，评审/CI 通过后在平台合并
  ```
- **交付规则**：功能开发完毕并合并到 `dev` 后，推送 `dev` 分支到远程仓库，然后在远程平台（GitHub/GitLab 等）提交 PR 将 `dev` 合并到 `main`。**禁止本地直接 push `main` 或在本地合并 `main`**，`main` 的更新只能通过平台 PR 完成。
- PR 合并到 `main` 后同步 `dev`：
  ```bash
  git switch dev
  git fetch origin
  git merge origin/main
  git push origin dev
  ```
- 本地 `.githooks` 已通过 `git config core.hooksPath .githooks` 生效：
  - `main` 上禁止 `commit`、`merge --commit`、`push`；
  - `dev` 上禁止普通提交（仅放行合并 feature 分支产生的合并提交）；
  - 推送 `main` 被拦截。
- 开工前先确认当前分支：`git branch --show-current`；不要在 `main` 或 `dev` 上直接改代码。
- 远端仓库需在平台设置中为 `main` 开启分支保护（禁止直接 push / force push，仅允许通过 PR 合并）；首次建远程仓库时若远端尚无 `main`，由管理员一次性推送本地 `main` 基线（唯一例外，可 `git push --no-verify -u origin main`），随后立即开启保护。

## 文档产出要求

每个任务在开发过程中必须产出并随代码提交以下两类文档（统一放在 `docs/superpowers/`）：

- **规格设计文档**：`docs/superpowers/specs/YYYY-MM-DD-<主题>-design.md`，说明背景与目标、非目标、约束、方案对比与取舍、详细设计、验证方式。
- **实施计划文档**：`docs/superpowers/plans/YYYY-MM-DD-<主题>.md`，按任务拆分步骤（`- [ ]` / `- [x]`），列出涉及文件、接口约定、命令与验证结果。

修改代码时同步更新对应规格和计划文档；没有规格设计文件和计划文档的任务视为未完成。

## 常用命令

后端（`backend/`，uv 管理）：

```bash
uv sync
uv run uvicorn app.main:app --reload --port 8001
uv run pytest -q
uv run pytest tests/test_chat.py::test_stream_chat_events_and_persistence -v
uv run alembic revision --autogenerate -m "描述"
uv run alembic upgrade head
```

前端（`frontend/`，pnpm 管理）：

```bash
pnpm install
pnpm dev          # 5173，/api 代理到 127.0.0.1:8001
pnpm build
pnpm lint
```

Docker 部署 / 数据库：

```bash
docker compose up -d mysql      # 仅启动 MySQL（本地开发用）
docker compose up -d --build    # 全栈部署：mysql + backend + frontend（Nginx 80 端口）
docker compose ps
docker compose logs -f backend frontend
docker compose down
```

- `backend/Dockerfile`：基于 `python:3.14-slim` + uv 构建，容器内 `alembic upgrade head && uvicorn ... --port 8000`
- `frontend/Dockerfile`：Node 24 构建后拷贝到 `nginx:alpine`；`frontend/nginx.conf` 负责 SPA fallback 与 `/api/` 反向代理（已关闭 proxy_buffering 以支持 SSE）
- `backend/.dockerignore` 排除了 `.env`，密钥通过 compose 环境变量（根目录 `.env`，参考 `.env.example`）注入
- 若 Docker 构建无外网访问，使用 `docker compose build --build-arg HTTP_PROXY=... --build-arg HTTPS_PROXY=...`；前端默认 npm 源为 `https://registry.npmmirror.com`（可用 `NPM_REGISTRY` 构建参数覆盖）
- 若容器运行时无法直连 DeepSeek API，可在根目录 `.env` 配置 `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY`（compose 已注入后端容器），Docker Desktop 环境一般为 `http://http.docker.internal:3128`

数据库：`docker compose up -d mysql` 启动 MySQL 8.4 容器 `jn-mysql`（127.0.0.1:3306，库 `jn`，用户 `jn_app`）。8001 端口为此项目后端开发端口（8000 可能被其他项目占用；容器内后端监听 8000 不对外暴露）。

## 架构要点

- **后端**：FastAPI 分层 `app/api/routes`（auth、conversations、chat、user、health）、`app/models`（User / Conversation / Message）、`app/schemas`、`app/services/deepseek.py`、`app/core`（配置与 JWT/Fernet 安全）、`app/db`。同步 SQLAlchemy 2 + PyMySQL，Alembic 迁移由 `alembic/env.py` 读取 `settings.database_url`。
- **认证**：JWT Bearer（`app/api/deps.py:get_current_user`），会话按 `user_id` 隔离；密码 bcrypt；用户 DeepSeek API Key 经 Fernet 加密存 `users.api_key_encrypted`，未设置时回退 `settings.deepseek_api_key`（`app/api/routes/user.py:resolve_api_key`）。
- **SSE 流式对话**：`POST /api/conversations/{id}/messages` 与 `/regenerate` 由 `app/api/routes/chat.py` 调用 DeepSeek 官方 Chat Completions（`stream: true`），向上游客户端转发事件 `reasoning` / `content` / `search` / `title` / `done` / `error`。流结束后（或客户端中断时）把 assistant 消息、`reasoning_content`、`server_tool_calls`、`annotations` 落库。
- **DeepSeek 接口约定**：模型为 `deepseek-flash`（UI 显示 DeepSeek-V4.1-Flash）与 `deepseek-v4-pro`；深度思考用 `thinking.type`；联网搜索用 `tools: [{"type":"deepseek_web_search"}]`；自动标题用 `title: {"enabled": true}`。当请求携带 `tools` 时，历史 assistant 消息必须原样回传 `reasoning_content` 与 `server_tool_calls`，否则上游返回 400（见 `_build_payload`）。余额来自 `GET /user/balance`。
- **前端**：React 19 + Vite + TypeScript，axios（`src/api/client.ts`）处理常规请求，`streamRequest` 用 `fetch` + `ReadableStream` 解析 SSE（需要携带 Authorization 头）；`src/context/AuthContext.tsx` 管理 token/user；`src/pages/ChatPage.tsx` 管理会话、消息与流状态；`src/components` 包括 Sidebar、MessageItem（`react-markdown` + `remark-gfm` + `rehype-highlight`）、Composer、ApiKeyModal。
- **测试**：`backend/tests/conftest.py` 用 SQLite 内存库覆盖 `get_db`，DeepSeek 上游在 `tests/test_chat.py` 中通过 monkeypatch `stream_chat` 模拟；不要依赖真实 API Key。
