# DeepSeek 聊天应用设计

## 目标

在 `jn` 脚手架上实现仿 DeepSeek 网页版聊天应用：

- 用户名 + 密码注册登录（JWT）
- 会话管理：列表、新建、删除、重命名（首次对话用 DeepSeek 自动标题，手动重命名优先）
- SSE 流式对话输出，支持深度思考（展示 reasoning_content）与联网搜索（官方 `deepseek_web_search` 工具，展示引用）
- Markdown 流式渲染、复制、重新生成、停止生成
- 模型切换：`deepseek-flash`（UI 显示 DeepSeek-V4.1-Flash）与 `deepseek-v4-pro`（UI 显示 DeepSeek-V4 Pro）
- DeepSeek API Key：每个用户可在界面保存自己的 Key（Fernet 加密存 MySQL），未保存时回退 `backend/.env` 的 `DEEPSEEK_API_KEY`；底栏显示 `/user/balance` 余额

## 数据模型

- `users`：id、username(unique)、password_hash、api_key_encrypted(nullable)、created_at
- `conversations`：id、user_id(FK)、title、created_at、updated_at
- `messages`：id、conversation_id(FK cascade)、role(user/assistant)、content、reasoning_content(nullable)、server_tool_calls(JSON)、annotations(JSON)、model(nullable)、created_at

`server_tool_calls` 与 `reasoning_content` 按 DeepSeek 多轮工具调用规则原样回传。

## 后端接口

- `POST /api/auth/register`、`POST /api/auth/login`、`GET /api/auth/me`
- `GET/POST /api/conversations`、`GET/PATCH/DELETE /api/conversations/{id}`
- `POST /api/conversations/{id}/messages`（SSE）、`POST /api/conversations/{id}/regenerate`（SSE）
- `PUT/DELETE /api/user/api-key`、`GET /api/user/balance`

SSE 事件：`reasoning`、`content`、`search`、`title`、`done`、`error`，data 为 JSON。

## 前端

- `/login`、`/register`、`/`（受保护）
- 左侧会话栏（新建对话、列表、重命名/删除、底部余额与更换 API Key、退出登录）
- 主区消息列表（Markdown 渲染、深度思考折叠块、引用链接、复制/重新生成）
- 底部输入区（深度思考、联网搜索切换标签，模型下拉，发送/停止）
- SSE 解析使用 `fetch` + `ReadableStream`（需携带 Authorization 头）

## 验证方式

- 后端 pytest 使用 SQLite 内存库隔离测试；mock DeepSeek 流式输出测试 SSE 事件与持久化
- 前端 `pnpm build`、`pnpm lint` 通过，启动前后端联调
