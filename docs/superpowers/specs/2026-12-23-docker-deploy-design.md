# Docker 容器化部署规格设计

## 背景与目标

项目前后端开发完成后，使用 Docker 容器化部署，通过 `docker compose up -d --build` 一键启动数据库、后端、前端三个容器，对外只需暴露前端入口（默认 80 端口）。

## 非目标

- 不包含 HTTPS 证书、域名、云服务器部署与 CI/CD 流水线
- 后端不直接对宿主机暴露端口，仅通过前端 Nginx 反向代理访问
- 不引入 Redis 等额外中间件

## 约束

- 运行环境：Docker 29 / Docker Compose v2，MySQL 8.4，Python 3.14，Node 24，pnpm 10
- 本地网络无法直连 npm 官方源，前端默认构建源使用 `https://registry.npmmirror.com`，并可通过构建参数覆盖
- 生产环境密钥不写入镜像：`backend/.dockerignore` 排除 `.env`，由根目录 `.env` 或 compose 环境变量注入
- 开发环境端口（后端 8001、前端 5173）与部署端口互不冲突

## 方案对比

| 方案 | 说明 | 取舍 |
| --- | --- | --- |
| A. 三容器 compose（选定） | `mysql` + `backend` + `frontend`（Nginx 托管静态资源并反代 `/api`） | 接近真实生产结构，前后端独立构建/升级，Nginx 可关闭缓冲支持 SSE；构建耗时稍多 |
| B. 前后端合并单容器 | 一个镜像同时跑 FastAPI 与静态资源 | 镜像耦合，Nginx 与 Python 运行时混杂，不采用 |
| C. 仅容器化后端/数据库 | 前端继续用 Vite dev server | 不满足“项目开发完毕后容器化部署”，不采用 |

## 详细设计

### 1. 后端镜像 `backend/Dockerfile`

- 多阶段构建：`python:3.14-slim` builder 通过 `uv`（`ghcr.io/astral-sh/uv:0.13.9`）执行 `uv sync --frozen --no-dev --no-install-project` 安装依赖
- 运行阶段复制 builder 的 `/app`（含 `.venv` 与源码），创建非 root 系统用户 `app` 运行
- `EXPOSE 8000`，启动命令 `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000`，容器启动自动迁移
- `backend/.dockerignore` 排除 `.venv`、`__pycache__`、`.pytest_cache`、`.env`、`tests`

### 2. 前端镜像 `frontend/Dockerfile`

- 多阶段构建：`node:24-alpine` 安装 `pnpm@10.26.1`，`pnpm install --frozen-lockfile && pnpm build`
- 构建阶段声明 `ARG NPM_REGISTRY=https://registry.npmmirror.com` 并设置 `npm_config_registry`，可覆盖
- 运行阶段基于 `nginx:alpine`，复制 `frontend/nginx.conf` 与构建产物 `dist`

### 3. Nginx 配置 `frontend/nginx.conf`

- `location /` 使用 `try_files $uri $uri/ /index.html` 支持 React Router history 路由
- `location /api/` 反代到 `http://backend:8000`（保留 `/api` 前缀），设置 `proxy_buffering off`、`proxy_cache off`、`proxy_read_timeout 300s`，保证 SSE 流式输出不被缓冲

### 4. Compose 编排 `docker-compose.yml`

- `mysql`：`mysql:8.4`，容器名 `jn-mysql`，映射 `127.0.0.1:3306:3306`，数据卷 `jn_mysql_data`，healthcheck 使用 `mysqladmin ping`
- `backend`：构建 `./backend`，容器名 `jn-backend`，`DATABASE_URL` 指向 `mysql:3306`；`SECRET_KEY`、`DEEPSEEK_API_KEY`、`DEEPSEEK_API_BASE` 从宿主机环境变量注入；`depends_on.mysql.condition: service_healthy`；healthcheck 请求 `http://127.0.0.1:8000/api/health`
- `frontend`：构建 `./frontend`，容器名 `jn-frontend`，映射 `${FRONTEND_PORT:-80}:80`；`depends_on.backend.condition: service_healthy`；healthcheck 使用 `wget` 访问 `/`
- 根目录 `.env.example` 提供 `FRONTEND_PORT`、`SECRET_KEY`、`DEEPSEEK_API_KEY`、`DEEPSEEK_API_BASE`

## 验证方式

- `docker compose config` 配置合法
- `docker compose build` 成功构建两个镜像
- `docker compose up -d` 后三个容器均 `healthy`
- 访问 `http://localhost/`、`http://localhost/login`、`http://localhost/api/health`
- 通过 Nginx 代理完成注册、会话创建、未配置 API Key 提示等 API 冒烟
- 无头浏览器访问 `/login` 正常渲染

## 实施结果

2026-12-23 已按本设计实现并通过上述验证，`jn-frontend:latest` 约 103MB，`jn-backend:latest` 约 312MB。
