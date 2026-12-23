# 全流程验证与问题修复规格设计

## 背景与目标

对已部署的前后端、数据库和 Docker 容器做一次全功能验证（接口、SSE 流式、UI 交互、异常路径），修复发现的问题，确保所有功能可运行且无报错、无明显 bug。

## 验证范围

- 后端单元测试（pytest）
- 前端构建与 lint
- Docker Compose 三容器健康检查
- 通过 Nginx 访问页面、`/api/health`、注册/登录、会话 CRUD、API Key 加密与余额
- 使用本地模拟 DeepSeek 上游（`/chat/completions` 流式 + `/user/balance`）验证：SSE 事件、深度思考、联网搜索引用、自动标题、多轮历史 `reasoning_content`/`server_tool_calls` 回传、重新生成、手动取消保存部分内容、上游失败 `error` 事件
- 无头浏览器（Edge + CDP）操作登录注册、新建/重命名/删除会话、API Key 弹窗、余额展示、模型切换、深度思考/联网搜索开关、Markdown 表格/代码/引用渲染、复制、重新生成

## 发现的问题与修复

1. **部署容器无法访问外网导致 DeepSeek API 不可达**
   - 现象：容器内直连 `api.deepseek.com` 报 `Network is unreachable`；通过 Docker Desktop 内部代理可正常返回 401（连通）。
   - 修复：`docker-compose.yml` 后端服务注入可选的 `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY`（来自根目录 `.env`）；`.env.example`、README、CLAUDE.md 补充说明。
2. **流式状态竞态**
   - 现象：切换/新建/删除会话中止旧流时，旧请求的 `finally` 可能把新流的 `streaming` 状态重置为 `false`。
   - 修复：`ChatPage.tsx` 的 `beginStream` 仅在 `abortRef.current === controller` 时才更新 `abortRef` 与 `streaming`；主动中止处同步 `setStreaming(false)`。
3. **前端 lint 警告（3 条 `react(set-state-in-effect)`）**
   - `AuthContext`：初始 `loading` 由是否已有 token 推导，effect 中不再同步 `setLoading(false)`。
   - `ApiKeyModal`：改为由父组件按条件挂载，移除 `open` 属性与重置 effect。
   - `ChatPage`：获取余额 effect 调用带同步 setState 的异步函数，添加规则的局部禁用注释。
4. **验证结论**：其余功能均正常，无运行时异常或控制台错误；`uv run pytest -q` 22 passed，前端 build 成功、lint 0 error / 0 warning，Docker 三容器 healthy。
