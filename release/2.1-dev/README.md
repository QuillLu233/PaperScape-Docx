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

## 启动

1. 解压到独立目录，例如 `Documents\PaperScape-2.1-Dev`。
2. 双击 `PaperScape.exe`。
3. 系统需要已有 WebView2 Runtime。

开发包可能包含未完成功能。发布验证使用单独的测试文稿目录。
