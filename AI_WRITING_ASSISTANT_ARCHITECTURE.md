# PaperScape AI Writing Assistant — 阶段 0 架构审查

> 版本：2.1.0-dev.0  
> 范围：仅架构审查、模块划分与独立骨架；未接入 UI、未发起网络请求、未存储 API Key。  
> 技术前提：Tauri 2 + React + TypeScript + 现有 Tiptap 编辑器；OpenAI-compatible Chat Completions。

## A. 现有架构分析

### A1. 编辑器组件与 Tiptap 实例

- 入口：`src/components/EditorPane.tsx`。
- 每个文稿面板通过 `useEditor()` 创建一个独立 Tiptap 实例：
  - `extensions` 来自 `createEditorExtensions()`（`src/editor/editorConfig.ts`）。
  - `content` 为 `ChapterFile.doc`（Tiptap JSON）。
  - `onUpdate` 把 `editor.getJSON()`、字数、摘要回传给上层。
- 实例通过 `onEditorReady` 提升到 `App.tsx`：
  - `leftTiptapEditor`
  - `rightTiptapEditor`
- `EditorToolbar` 通过 `useEditorState` 读取当前实例的选区/格式状态。
- 分屏时两个 `EditorPane` 各自持有实例，`activePane` 决定工具栏作用于哪一个。
- 选区是 ProseMirror 原生 `state.selection`，尚未暴露给任何 AI 服务。
- 外层 `EditorPaneHandle` 只暴露 focus/blur/undo/redo/selectAll/openFind，没有文本插入 API；AI 应用结果需要新增受控的 Tiptap 事务入口。

### A2. 顶部工具栏、侧边栏、设置页

- 顶部：
  - `TitleBar` + `MenuBar` 负责窗口、菜单和文件/章节入口。
  - `EditorToolbar` 是编辑器富文本工具栏。
- 左侧：
  - 文件模式：`FileTree`。
  - 项目模式：`ChapterSidebar`。
- 右侧：
  - `SettingsPanel` 以 `aside` 形式存在，`usePanels` 控制开合，CSS 变量控制宽度。
  - 面板不是全局路由，而是 workspace flex 布局中的一个成员。
- 布局：
  - `App.tsx` 的 `workspace` 内依次放置侧栏、编辑器、设置面板。
  - 主题 Token、纸张、字体、缩放都由现有 appearance 系统控制。
- 结论：AI 面板最适合作为**右侧可折叠 aside/抽屉**，与 Settings 互斥或叠加，不改变编辑器主结构。

### A3. Tauri Rust 命令与前端通信

- 前端统一通过 `@tauri-apps/api/core` 的 `invoke` 调用命令。
- API 封装位于：
  - `src/project/api.ts`
  - `src/workspace/api.ts`
  - `src/fonts/api.ts`
  - `src/media/mediaApi.ts`
- Rust 模块：
  - `src-tauri/src/lib.rs` 注册命令
  - `project.rs`、`workspace.rs`、`font.rs`、`media.rs`
- 命令返回 `Result<T, String>`，前端把字符串直接显示为错误。
- 参数使用 camelCase；Rust 结构体使用 `#[serde(rename_all = "camelCase")]`。
- 目前没有 HTTP 客户端、没有 SSE 通道、没有事件式流式数据；媒体用轮询命令。
- 权限在 `src-tauri/capabilities/default.json` 中声明，目前只有 core/window 权限。

### A4. 本地配置、自动保存、历史版本

- UI 偏好：`localStorage`，键以 `paperscape.*` 开头。
- 项目配置：项目文件夹内 `project.json`，包含 appearance、settings、章节摘要。
- 项目自动保存：
  - `useProject` 编辑后约 800ms 自动保存章节。
  - 项目元数据约 350ms 防抖保存。
  - `beforeunload` 触发 flush。
- DOCX 直接模式：
  - `useDocumentWorkspace` 在停止编辑后约 1200ms 写恢复草稿。
  - 自动保存前检查外部修改（modified/size）。
  - 覆盖前自动备份。
- Rust 历史：
  - 章节历史约 30 秒间隔、最多 40 份。
  - 项目元数据历史最多 30 份。
  - recovery 草稿在正式写入前落盘，异常退出可恢复。
  - 写入使用临时文件 + 原子替换。
- AI 不应直接改保存层；它只产生一次 Tiptap 编辑，随后沿用现有 autosave/history。

### A5. 分屏与专注模式

- 分屏状态集中在 `App.tsx`：
  - `splitOpen`
  - `splitRatio`（保存**右栏宽度百分比**）
  - `activePane: 'left' | 'right'`
  - 两个独立 `useDocumentWorkspace` 与两个 `EditorPane`。
- `splitRatioFromPointer` 在 `src/lib/splitPane.ts` 中处理中线反向问题。
- 分屏共享工具栏绑定 `activeTiptapEditor`；右侧默认只读，可解锁编辑。
- 专注模式：
  - `focusMode` + `FocusOverlay`。
  - CSS 隐藏 TitleBar、侧栏、设置、状态栏、文档信息栏。
  - 专注模式自动全屏；背景参数单独调节。
- AI 面板在分屏时应绑定**当前活动面板**的编辑器，不能默认左侧。
- 专注模式建议只保留“AI 浮动入口/最小面板”，不挤压纸张。

### A6. 日志、错误处理与测试

- 前端没有统一日志框架，也没有 `console` 业务日志。
- 错误路径：
  - hook 内 `setError(string)`
  - `role="alert"`、`document-error`、`app-toast`
  - 部分错误只在组件内显示。
- Rust 全部使用 `Result<_, String>`；没有 `log`/`tracing` 初始化。
- 测试：
  - 前端 Vitest + jsdom + Testing Library。
  - 34 个测试文件，130 个测试通过。
  - Rust 单元测试位于各模块；AI 骨架新增 4 个协议测试。
  - 现有测试不 mock 网络，因为没有网络层。
- AI 需要补充可脱敏的诊断日志，但不得记录 API Key、完整提示词或正文。

## B. 建议新增的文件与模块

### B1. 本阶段已落地的独立骨架

```text
src/ai/
├─ types.ts             AI 消息、连接、流事件、建议、应用模式
├─ connections.ts       Base URL 归一化、连接校验、Key 掩码
├─ promptEngine.ts      内置提示词、提示词构建，不依赖 API
├─ documentContext.ts   选区/段落/前后文抽取与长度限制
├─ transport.ts         前端侧 Chat 流接口与事件校验
├─ apply.ts             替换/插入/复制计划与 Tiptap 应用
├─ index.ts
├─ connections.test.ts
├─ promptEngine.test.ts
├─ documentContext.test.ts
├─ transport.test.ts
└─ apply.test.ts

src-tauri/src/ai.rs     Rust 协议类型、SSE 缓冲、OpenAI chunk 解析
```

这些文件尚未接入 `App.tsx`，不会改变现有界面或数据。

### B2. 后续阶段新增

```text
src/ai/
├─ service.ts            请求编排：上下文 → 提示词 → transport → 建议
├─ useAiAssistant.ts     面板状态、流式文本、取消、应用
├─ AiPanel.tsx           右侧 AI 抽屉
├─ AiSettingsSection.tsx 连接管理 UI
├─ AiSelectionAction.tsx 选区浮动入口
└─ sse.ts                前端测试用 SSE 工具（正式网络仍在 Rust）

src-tauri/src/
├─ ai_store.rs           连接配置与 Key 存储
├─ ai_transport.rs       reqwest + SSE + 取消
└─ ai_commands.rs        Tauri 命令
```

## C. 前端与 Rust 的职责划分

### Rust 负责

- 保存连接配置：名称、Base URL、模型、API Key。
- 对前端只返回 `PublicAiConnection`，永不返回 Key。
- 校验 Base URL，只允许 http/https；禁止凭据、file、data 等 scheme。
- 发起 `POST {baseUrl}/chat/completions`，`stream: true`。
- 解析 SSE、`[DONE]`、错误 JSON、空响应。
- 维护请求注册表与取消令牌。
- 设置连接/首字节超时，限制响应体大小。
- 通过 Tauri Channel 或 `ai:stream` 事件推送：
  - `delta`
  - `done`
  - `error`
- 日志脱敏：不写 Key、正文、完整 prompt。

### 前端负责

- 连接列表、当前连接、模型选择；表单只把 Key 提交给 Rust。
- 提示词引擎：动作、系统提示、用户指令、上下文拼接。
- 从当前 Tiptap 实例提取选区与段落上下文。
- 面板对话状态、流式增量渲染、取消按钮。
- 选区范围快照、替换/插入/复制选择。
- 应用结果到 Tiptap，并保留一次可撤销事务。
- 分屏时绑定 `activeTiptapEditor`。
- 所有 UI 主题、布局、键盘操作沿用现有组件规范。

### 关键边界

- 前端**不直接 fetch** 模型 API，避免 CORS、Key 暴露和流解析分裂。
- 提示词不写入 Rust；Rust 只接收 `messages`。
- AI 结果不直接写 DOCX/项目 JSON；只改编辑器状态，交给现有保存链路。

## D. 各阶段实施顺序

### Phase 0 — 审查与骨架（本次）

- 完成架构分析。
- 落地 `src/ai/*` 纯模块与测试。
- 落地 `src-tauri/src/ai.rs` 协议/SSE 骨架与测试。
- 不接入 UI，不新增网络依赖。

### Phase 1 — Rust 连接与流式基础

- 增加 `reqwest`（rustls）、`futures-util`、请求注册表。
- 实现 `ai_connections_list/save/delete/set_active`。
- 实现 `ai_chat_stream(connectionId, request, channel)`。
- 实现 `ai_cancel(requestId)`。
- 连接配置写入 app config 目录；Key 使用 Windows DPAPI 或凭据存储封装。
- 测试：SSE 分块、错误 JSON、取消、超时、Key 不出现在序列化结果。

### Phase 2 — 前端服务与连接设置

- 实现 `service.ts` / `useAiAssistant.ts`。
- `AiSettingsSection`：多连接增删改、当前连接、模型。
- 连接测试按钮：发送极短请求或 `/models`（若兼容）。
- 测试：mock transport、错误呈现、连接切换。

### Phase 3 — AI 面板与选区入口

- 右侧 `AiPanel` 抽屉，复用 Settings 的宽度/开合/主题样式。
- 选区浮动按钮：润色、重写、续写、总结、扩写、自定义。
- 流式输出、停止、重新生成。
- 分屏绑定活动编辑器；专注模式使用最小悬浮入口。

### Phase 4 — 结果应用与上下文范围

- 应用模式：替换选区、插入到选区后、仅复制。
- 选区范围快照校验，防止异步返回后误改位置。
- 一次 Tiptap 事务，支持 Ctrl+Z。
- 上下文范围：选区 / 当前段 / 前后各 N 字；暂不默认整篇。
- 测试：选区失效、空结果、分屏右栏、DOCX/项目两种模式。

### Phase 5 — 加固与发布

- 连接错误、限流、超时、离线、模型不支持流式的提示。
- Key 脱敏日志、发布包无测试连接配置。
- 2.1 开发包验收、2.0 包体保持冻结。
- 更新 README、CHANGELOG、开发说明。

## E. 技术风险

1. **OpenAI-compatible 并非完全一致**
   - Base URL 是否带 `/v1`、SSE 是否标准、`delta.content` 是否存在、错误 JSON 结构都可能不同。
   - 需要兼容层与明确的“不支持”错误，而不是静默失败。

2. **SSE 分块与取消**
   - 网络 chunk 可能拆开一行或一个 JSON。
   - 取消后仍可能收到尾部事件；必须按 requestId 丢弃。
   - 需要首字节/总时长超时。

3. **API Key 安全**
   - localStorage 不适合存 Key。
   - Rust 配置文件也需限制读取并使用 DPAPI/凭据存储；日志、崩溃报告、错误对象都不能带 Key。
   - 自定义 Base URL 带来 SSRF/恶意端点风险；只允许 http/https，禁止凭据与本地文件。

4. **异步结果与选区漂移**
   - 请求期间用户可能继续编辑、切换文稿、切换分屏面板。
   - 必须保存 `{documentKey, from, to, sourceText}` 快照；应用前校验，失效则要求重新生成。

5. **分屏与编辑器身份**
   - 左右两个 Tiptap 实例；AI 结果必须落到发起请求的实例。
   - 不能在异步回调中使用旧的 `editor` 引用；需要按 pane/doc key 校验。

6. **IME 与撤销**
   - 中文组合输入进行中禁止应用结果。
   - 应用结果要形成单次 undo 步骤，不能破坏原撤销历史。

7. **上下文与隐私**
   - 小说正文可能很长；默认只发选区/前后文，不默认整篇。
   - 图片、DOCX 嵌入对象不能进入上下文。
   - 用户需要明确看到“将发送哪些文字”。

8. **UI 空间**
   - 窄分屏 + 右侧 AI 面板会压缩编辑区。
   - 需要抽屉/浮层策略，并沿用现有主题 Token。

9. **测试与真实网络**
   - 单元测试不能依赖真实 API。
   - 需要本地 mock SSE 服务器或可注入 transport，覆盖错误、慢响应、取消。

10. **现有项目没有日志**
    - AI 接入会放大排障难度；需要最低限度的脱敏日志与请求阶段状态。

## F. 后续阶段的验收方法

### Phase 0 验收（本次）

- 架构文档完整覆盖 A–F。
- `src/ai` 纯模块通过 TypeScript 与单元测试。
- Rust `ai.rs` 协议测试通过。
- 不新增 AI 网络请求、不存储 Key、不改变现有 UI。
- 前端 130 个测试与 Rust 26 个测试保持通过。

### Phase 1 验收

- 连接 CRUD 命令可用，返回对象不含 Key。
- 使用本地 mock SSE 服务完成流式输出。
- 取消后不再追加文本；错误 JSON 显示可读消息。
- Key 不出现在日志、错误、JSON 响应中。
- Rust 测试覆盖 SSE 分块、`[DONE]`、错误、取消。

### Phase 2 验收

- 可保存两个以上连接并切换。
- Base URL 校验拒绝 ftp/file/带凭据 URL。
- 连接失败显示明确错误，不泄漏 Key。
- 前端 transport 可注入 mock，不依赖真实 API。

### Phase 3 验收

- AI 面板可在文件模式、项目模式、分屏模式打开。
- 流式文本逐字进入面板，停止按钮有效。
- 分屏时只对活动面板发起请求。
- 专注模式有可用入口且不遮挡正文。

### Phase 4 验收

- 替换选区、插入到选区后、复制三种模式均可用。
- 异步返回后若选区已变化，拒绝直接替换并提示。
- 应用后 Ctrl+Z 可撤销为单步。
- DOCX 模式与项目章节都能正常保存，不绕过现有备份/恢复。

### Phase 5 验收

- 断网、401、429、500、超时、空响应、非流式响应均有可读提示。
- 2.1 开发包数据与 2.0 包完全隔离。
- 发布包不包含测试连接或测试 API Key。
- README、CHANGELOG、开发说明与验收记录齐全。

## 本阶段完成情况

- 已审查 A1–A6 对应代码。
- 已新增 `src/ai` 骨架、测试与 `src-tauri/src/ai.rs` 协议骨架。
- 未连接 UI，未新增网络依赖，未写入任何 API Key。
- 下一步等待 Phase 1 指令。

## Phase 1 实施记录（2026-12-08）

- 已实现 Rust 连接存储、DPAPI Key 保护、连接 CRUD、默认连接和 Key 不回传。
- 已实现 OpenAI-compatible Chat Completions 非流式连接测试与 SSE 流式请求。
- 已实现 `ai_connection_test`、`ai_chat_start`、`ai_chat_cancel` 命令和 `ai:stream` 事件。
- 已实现「设置 → AI 与模型」、多连接管理、输出上限、连接测试、开发用流式调试面板。
- 已用本地 OpenAI-compatible HTTP/SSE 服务验证保存、读取、重启保留、成功测试、流式回复、停止、401/404/429 错误映射。
- 阶段 2 已接入工具栏 AI 面板、提示词引擎、写作偏好、上下文范围、流式 Markdown、分析分段、复制/重新生成/继续提问。
- 阶段 3 已接入选区浮动入口、请求快照、原文/建议对比、接受修改、续写插入、Tiptap 事务应用、撤销/重做和文稿切换校验。
- 阶段 4 已接入八项写作功能、文本级 Diff、提示词版本/预设、usage、长上下文确认、错误重试和格式保护。
