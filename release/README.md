# PaperScape 发布物目录

按版本隔离，避免 2.0 正式包与 2.1 开发包混用。

```text
release/
├─ PaperScape-v1.1.3-Portable.zip
├─ PaperScape-v1.1.2-Portable.zip
├─ PaperScape_1.0.0_x64-setup.exe
├─ PaperScape-1.0.0-portable.zip
├─ SHA256SUMS.txt              # 1.x 包校验
├─ 2.0/
│  ├─ packages/               # 2.0.0 / 2.0.1 / 2.0.2 与 2.0 dev 包
│  ├─ docs/                   # 2.0 更新简报、修复图
│  └─ SHA256SUMS.txt
└─ 2.1-dev/
   ├─ PaperScape-v2.1.0-dev.0-Portable.zip
   ├─ README.txt
   └─ SHA256SUMS.txt
```

## 2.0 系列

- 已冻结在 `release/2.0/`。
- 2.0 分支：`release/2.0`
- 2.0 标签：`v2.0.0`、`v2.0.1`、`v2.0.2`
- 2.0 开发包仍保留在 `2.0/packages/`，只作历史归档。

## 2.1 开发系列

- 唯一开发包：`2.1-dev/PaperScape-v2.1.0-dev.0-Portable.zip`
- 开发分支：`dev/2.1`
- 应用标识：`com.paperscape.dev21`
- 数据目录：`%LOCALAPPDATA%\com.paperscape.dev21\EBWebView`

2.1 开发包与 2.0、1.1 的数据完全隔离；不要用 2.1 包直接打开日常文稿目录做发布验证。

## 校验

```powershell
Get-FileHash .\2.0\packages\PaperScape-v2.0.2-Cleanroom-Portable.zip -Algorithm SHA256
Get-FileHash .\2.1-dev\PaperScape-v2.1.0-dev.0-Portable.zip -Algorithm SHA256
```
