# 项目初始化设计

## 目标

在空目录 `jn/` 中初始化一个可运行的前后端分离项目骨架：React（Vite + TypeScript）前端、FastAPI 后端、MySQL 8 数据库（Docker 运行）。前后端通过 `/api` 代理打通，后端启动时验证数据库连通性。

## 非目标

- 不含登录鉴权、示例业务 CRUD
- 不配置生产部署（Nginx、HTTPS、CI）

## 约束

- 本机 Python 3.14、Node 24、pnpm 10、uv 0.13、Docker 29
- 本机 8000 端口被 `fastapi-last-local-api-1` 占用，后端使用 **8001**
- 已有的 `fastapi-last-local-mysql-1`（3307）属于其他项目，不复用；新建独立容器 `jn-mysql` 映射 **3306**
- 驱动选用同步 `PyMySQL`（避免 `asyncmy` 在 Python 3.14 的兼容风险），MySQL 8 的 `caching_sha2_password` 需要 `cryptography`

## 方案

选定的结构：

```
jn/
├── docker-compose.yml        # MySQL 8.4 容器
├── backend/                  # uv + FastAPI + SQLAlchemy 2 + Alembic
├── frontend/                 # Vite + React + TS + axios + react-router-dom
└── docs/
```

- 后端：`app/core/config.py` 用 pydantic-settings 读 `.env`；`app/db/session.py` 提供 `engine`/`SessionLocal`/`get_db`；`app/api/routes/health.py` 提供 `GET /api/health`（执行 `SELECT 1`）；CORS 允许 `http://localhost:5173`。
- 前端：Vite 代理 `/api` -> `http://127.0.0.1:8001`；首页请求 `/api/health` 展示前后端及数据库状态。
- 数据库：`jn` 库、用户 `jn_app`，凭据写入 `backend/.env`（被 git 忽略），`docker-compose.yml` 中保留同样凭据供本地启动。

## 未决/后续

- 业务表模型与 Alembic 迁移待业务需求确定后再添加。
