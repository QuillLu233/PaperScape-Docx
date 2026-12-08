# PaperScape AI 使用说明（2.1 开发阶段 1）

## 入口

打开任意文稿或项目后，右侧「设置」面板中进入 **AI 与模型**。

> 启动页不显示设置面板；需要先新建/打开文稿。

## 配置连接

需要填写：

```text
配置名称
API Base URL
API Key
Model ID
输出上限（tokens，默认 1024）
是否设为默认连接
```

Base URL 示例：

```text
https://api.openai.com/v1
https://openrouter.ai/api/v1
https://example.com/api/v1
http://127.0.0.1:11434/v1
```

可以填写服务商给出的完整兼容地址，也可以只填写根地址；缺少 `/v1` 时会自动补上。已经带 `/chat/completions` 的地址会被归一化。

保存后会保留多份连接；可编辑、删除、切换默认连接。编辑连接时 API Key 留空表示保留原密钥。

## 密钥与便携版

- 普通配置：`ai-connections.json`，位于应用配置目录。
- API Key：`ai-secrets.json`，值为 Windows DPAPI 加密后的密文，不保存明文，也不会回传到 WebView。
- DPAPI 绑定当前 Windows 用户和当前计算机。
- 把便携版复制到另一台电脑，或换一个 Windows 用户登录：
  - 连接名称、Base URL、Model ID 仍会保留；
  - API Key 无法解密，需要重新填写；
  - 如果旧机器的用户配置被整体迁移，通常仍然需要重新输入，因为 DPAPI 不保证跨机器迁移。
- 不要把 `ai-secrets.json` 当成可跨设备复制的 Key 文件。

2.1 开发包配置目录：

```text
%APPDATA%\com.paperscape.dev21
```

2.0 正式包使用不同的应用标识，不会读取这里的 AI 配置。

## 测试连接

每个连接都有「测试连接」按钮。测试会：

- 发送一次极小的 Chat Completions 请求；
- 使用该连接的 Model ID；
- 成功后显示模型名称和耗时；
- 失败时区分密钥无效、权限不足、模型不存在、额度/频率限制、服务不可用、超时和网络错误。

测试请求可能产生少量 API 费用。

## 流式响应测试（开发）

设置面板底部有 **流式响应测试（开发）**：

- 选择连接；
- 输入一条消息；
- 点击「发送」逐字查看回复；
- 点击「停止」中断当前请求；
- 点击「清空」清理输出。

这个区域只测试 API 连接和 SSE，不修改任何文稿，不包含编辑器应用结果。

## 默认限制

- 本阶段只实现连接、测试和流式调试。
- 不做编辑器选区、改写、续写或结果应用；这些在后续阶段接入。
- 对话不会持久化。
- 非流式响应会作为一次性文本显示。
- 输出上限默认 1024 tokens，可随连接配置调整。
- 请求默认超时 120 秒；连接测试超时 45 秒。
- 服务端必须实现 OpenAI-compatible Chat Completions；不同服务商对 `max_tokens`、模型名和错误结构可能有差异。

## 开发验证

本地 mock OpenAI 服务可用于验证：

```text
POST http://127.0.0.1:18081/v1/chat/completions
Authorization: Bearer test-key
model: mock-model / slow-model / missing-model / quota-model
```

开发包只用于测试，不应把测试 API Key 写入发布包或提交到仓库。
