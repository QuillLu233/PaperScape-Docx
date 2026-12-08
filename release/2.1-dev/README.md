# PaperScape 2.1 开发专用包

```text
PaperScape-v2.1.0-dev.0-Portable.zip
```

- 版本：`2.1.0-dev.0`
- 分支：`dev/2.1`
- 应用标识：`com.paperscape.dev21`
- 数据目录：`%LOCALAPPDATA%\com.paperscape.dev21\EBWebView`
- 包内：`PaperScape.exe`、`README.txt`

## 隔离规则

- 只使用 `com.paperscape.dev21` 数据目录。
- 不读取 2.0、1.1 或普通版的最近项目、主题、会话或上次文稿。
- 2.0 正式包保存在 `release/2.0/packages/`，不要替换成此开发包。
- 首次启动停在启动页，最近列表为空。

## AI 与模型

- 设置 → AI 与模型。
- 支持多份 OpenAI-compatible 连接、连接测试、流式测试、停止生成。
- 编辑器工具栏「AI 助手」面板：润色、分析、续写、自由对话、写作偏好、上下文范围、Markdown 结果、复制、重新生成。
- 选中文字出现 AI 快捷入口；润色/续写结果确认后写回正文，支持 Ctrl+Z/Ctrl+Y。
- 八项写作功能、文本级 Diff、提示词模板/预设、usage、长文本确认与格式保护。
- API Key 使用 Windows DPAPI 保护；换电脑或 Windows 用户后需重新填写。
- 本阶段不做编辑器改写。
- 详见仓库根目录 `AI_USAGE.md`。

## 启动

1. 解压到独立目录，例如 `Documents\PaperScape-2.1-Dev`。
2. 双击 `PaperScape.exe`。
3. 系统需要已有 WebView2 Runtime。

开发包可能包含未完成功能。发布验证使用单独的测试文稿目录。


## 共享数据包

`PaperScape-v2.1.0-dev.0-Shared-Portable.zip` 使用 `com.paperscape.cleanroom`，与 2.0 正式版共用数据目录，可读取 2.0 的主题、最近项目和设置。

普通 `PaperScape-v2.1.0-dev.0-Portable.zip` 使用 `com.paperscape.dev21`，完全隔离。

两个包不要同时运行；升级前备份 `%LOCALAPPDATA%\com.paperscape.cleanroom` 和 `%APPDATA%\com.paperscape.cleanroom`。
