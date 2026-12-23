# Docker 容器化部署实施计划

> **For agentic workers:** 按任务顺序执行，每步完成后验证再继续。

**Goal:** 用 Docker Compose 编排 MySQL、FastAPI 后端、Nginx 前端三个容器，一键完成部署。

**Architecture:** 后端多阶段构建（`python:3.14-slim` + uv，容器内 8000，启动自动迁移）；前端 Node 24 构建后由 `nginx:alpine` 托管并通过 `/api/` 反代后端；MySQL 8.4 使用命名卷持久化。

**Tech Stack:** Docker 29 / Docker Compose v2、Nginx、uv、pnpm、MySQL 8.4。

**Spec:** `docs/superpowers/specs/2026-12-23-docker-deploy-design.md`

## Global Constraints

- 后端容器不映射宿主机端口；前端默认映射 80（可由 `FRONTEND_PORT` 覆盖）
- 镜像内不包含 `backend/.env`
- Nginx 必须关闭 `/api/` 代理缓冲以支持 SSE
- 前端构建默认 npm 源为 `https://registry.npmmirror.com`（`NPM_REGISTRY` 可覆盖）

## Review Focus

- 后端容器启动时数据库尚未就绪：通过 `depends_on` + MySQL healthcheck 保证
- SSE 经 Nginx 反代被缓冲：配置 `proxy_buffering off` / `proxy_cache off` / 长超时
- React Router 刷新子路由 404：Nginx `try_files ... /index.html`
- 构建容器无外网：支持 `HTTP_PROXY` / `HTTPS_PROXY` 构建参数
- 非 root 运行后端避免容器逃逸风险

---

### Task 1: 后端镜像

**Files:** Create `backend/Dockerfile`、`backend/.dockerignore`

- [x] 多阶段 Dockerfile：builder 用 uv 安装锁定依赖，运行阶段非 root `app` 用户
- [x] `.dockerignore` 排除 `.venv`、`.env`、缓存与测试
- [x] `docker compose build backend` 成功，镜像内可 `import fastapi, sqlalchemy, pymysql, alembic`

### Task 2: 前端镜像与 Nginx

**Files:** Create `frontend/Dockerfile`、`frontend/.dockerignore`、`frontend/nginx.conf`

- [x] Node 24 + pnpm 构建，默认源 npmmirror，可传 `NPM_REGISTRY`
- [x] Nginx 托管 `dist`，SPA fallback + `/api/` 反代 + 关闭缓冲
- [x] `docker compose build --build-arg HTTP_PROXY=... --build-arg HTTPS_PROXY=... frontend` 成功

### Task 3: Compose 编排

**Files:** Modify `docker-compose.yml`；Create `.env.example`

- [x] 增加 `backend`、`frontend` 服务，配置健康检查、`depends_on` 条件
- [x] 环境变量支持 `.env` 注入，新增 `.env.example`
- [x] `docker compose up -d` 三个容器均 healthy

### Task 4: 文档与验证

**Files:** Modify `README.md`、`CLAUDE.md`

- [x] 更新 README 部署说明与本地开发数据库启动命令
- [x] 更新 CLAUDE.md 的 Docker 命令与架构说明
- [x] 验证 `http://localhost/`、`/login`、`/api/health` 经 Nginx 可达
- [x] 通过 Nginx 代理完成注册、新建会话、未配置 Key 错误提示冒烟测试
- [x] 无头浏览器访问 `http://localhost/login` 渲染正常
