# 项目初始化实施计划

> **For agentic workers:** 按任务顺序执行，每步完成后验证再继续。

**Goal:** 生成可运行的 React + FastAPI + MySQL 项目骨架并验证前后端与数据库打通。

**Architecture:** `backend/` 为 FastAPI 应用，同步 SQLAlchemy 2 + PyMySQL 连接 Docker 中的 MySQL 8.4；`frontend/` 为 Vite React TS 应用，开发服务器代理 `/api` 到后端 8001 端口。

**Tech Stack:** Vite 7 / React 19 / TypeScript / axios / react-router-dom / pnpm；FastAPI / SQLAlchemy 2 / PyMySQL / Alembic / pydantic-settings / uv；MySQL 8.4 (Docker)。

**Spec:** `docs/superpowers/specs/2026-12-23-project-init-design.md`

## Global Constraints

- 后端端口 8001，MySQL 端口 3306，MySQL 容器名 `jn-mysql`
- 库名 `jn`，用户 `jn_app`
- 数据库 URL 带 `charset=utf8mb4`
- `.env` 不提交，提供 `.env.example`

## Review Focus

- 数据库未启动时 `/api/health` 返回 503 而非 500
- Vite 代理路径正确、CORS 允许 5173
- Alembic 能读取 `.env` 中的数据库 URL

---

### Task 1: MySQL Docker 容器

**Files:** Create `docker-compose.yml`、`.gitignore`、`README.md`

- [ ] 写 `docker-compose.yml`（mysql:8.4，容器名 `jn-mysql`，3306:3306，`MYSQL_DATABASE=jn`、`MYSQL_USER=jn_app`、`MYSQL_PASSWORD=jn_pass`、`MYSQL_ROOT_PASSWORD=root_pass`，healthcheck）
- [ ] 写 `.gitignore`（忽略 `.env`、`node_modules`、`.venv`、`__pycache__`、`dist` 等）和 `README.md`
- [ ] `docker compose up -d` 并等待 healthy

### Task 2: 后端骨架

**Files:** `backend/pyproject.toml`、`.env`、`.env.example`、`app/main.py`、`app/core/config.py`、`app/db/session.py`、`app/db/base.py`、`app/api/routes/health.py`、`tests/test_health.py`、`alembic.ini`、`alembic/env.py` 等

**Interfaces:**
- `Settings.database_url: str`、`Settings.cors_origins: list[str]`
- `get_db() -> Generator[Session, None, None]`
- `GET /api/health` -> `{"status": "ok", "database": "ok"}`，数据库异常返回 503

- [ ] `uv init` + 添加依赖 `fastapi uvicorn[standard] sqlalchemy pymysql cryptography pydantic-settings alembic`，dev 依赖 `pytest httpx`
- [ ] 编写配置、数据库会话、健康检查路由、CORS 与 lifespan
- [ ] 编写测试：健康接口成功与数据库失败（依赖覆盖）两种场景
- [ ] `uv run pytest -q` 通过
- [ ] 初始化 Alembic 并配置 `env.py` 读取 `settings.database_url`；`uv run alembic upgrade head` 成功
- [ ] `uv run uvicorn app.main:app --port 8001` 后 `curl /api/health` 返回 200

### Task 3: 前端骨架

**Files:** `frontend/`（Vite 模板）、`vite.config.ts`、`src/api/client.ts`、`src/App.tsx`、`src/pages/Home.tsx`

- [ ] `pnpm create vite frontend --template react-ts`
- [ ] `pnpm add axios react-router-dom`
- [ ] 配置代理 `/api -> http://127.0.0.1:8001`
- [ ] 首页调用 `/api/health` 展示后端与数据库状态
- [ ] `pnpm build` 通过，`pnpm dev` 页面能拿到 `{"status":"ok","database":"ok"}`

### Task 4: 联调验证

- [ ] 同时启动 MySQL、后端 8001、前端 5173，验证前端页面显示连接成功
- [ ] 停止数据库时 `/api/health` 返回 503
