# PaperScape AI 2.1 终测版发布说明

## 范围

PaperScape AI Writing Assistant 阶段 1–4，基于 2.1.0-rc.2 终测分支。

```text
分支：dev/2.1
包：release/2.1-rc/PaperScape-v2.1.0-rc.2-Portable.zip
```

## 功能

- OpenAI-compatible 连接管理：多连接、默认连接、模型、输出上限
- API Key：Windows DPAPI 密文，不返回 WebView
- 连接测试：密钥、权限、模型、额度、超时、网络错误
- 流式 Chat Completions、停止、重试、重新生成
- 服务商返回 usage 时显示总 token 数
- DeepSeek/OpenAI/OpenRouter/本地 Base URL 与模型建议
- AI 总开关：可隐藏工具栏入口、选区入口和连接配置
- 窗口最大化改为单次 resize，避免多轮布局掉帧
- 编辑器工具栏 AI 助手面板，默认 360px，可调整宽度
- 选区浮动入口：润色、分析、续写、更多
- 八项写作功能：润色、纠错校对、自定义改写、文本扩写、文本精简、文本分析、智能续写、自由对话
- 写作偏好：修改强度、写作风格、默认上下文、自定义要求
- 提示词管理：模板说明、版本号、附加指令、自定义预设、恢复默认
- 文本级 Diff：保留、删除、新增；长文本使用句级 Diff
- 润色/校对/改写/扩写/精简结果可接受、保留原文或重新生成
- 续写结果可插入光标、复制或放弃
- Tiptap 事务写回，Ctrl+Z/Ctrl+Y 兼容
- 选区快照、文稿标识、版本/哈希和原文校验
- 跨段、图片、表格、行内格式选区只复制，不自动替换

## 内置提示词版本

所有内置任务模板当前为 `v1`：

```text
自定义改写 / 智能润色 / 智能续写 / 纠错校对
文本分析 / 文本精简 / 文本扩写 / 自由对话 / 自定义指令
```

## 兼容性限制

- 自动写回优先支持普通段落和纯文本；复杂富文本格式不自动替换。
- 不同 OpenAI-compatible 服务商对 `max_tokens`、usage、错误结构和流式格式支持不同。
- 本版不包含团队同步、在线账号、云端历史或自动改写整篇文稿。
- DPAPI 绑定当前 Windows 用户；换电脑或用户后需要重新填写 API Key。
- 外部 API 可能产生费用；连接测试和生成前界面会提示。

## 验证

```text
前端：36 个测试文件，131 个测试通过
Rust：26 个测试通过
TypeScript：通过
Tauri Release：通过
```

终测包使用 `com.paperscape.cleanroom`，继承 2.0 记忆；升级前备份 cleanroom 数据目录。

实际验证：

- 连接保存/读取/重启保留
- 连接测试成功与 401/404/429
- 流式回复、停止、复制、重新生成
- 选区浮动入口
- 润色 Diff、接受修改、Ctrl+Z、Ctrl+Y
- 分析问题/建议分段
- 续写插入
- 提示词预设保存与恢复默认
- 服务商 usage 显示
- 面板宽度调整和关闭恢复
- 应用守卫与格式保护

说明：外部服务商 API Key 未在开发环境提供，完整端到端流程使用本地 OpenAI-compatible 服务验证；外部付费 API 未发送请求。

## 相关文档

- `AI_USAGE.md`
- `AI_WRITING_ASSISTANT_ARCHITECTURE.md`
- `README.md`
- `CHANGELOG.md`
