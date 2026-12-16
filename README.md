# 闪压 · Codex 独立插件

插件内置双端图片引擎和 PDF 工具，**无需安装闪压桌面版，首次使用即可离线压缩**。支持 macOS 13 及以上版本和 Windows 10/11 x64。需要支持本地插件的 Codex 和 Node.js 18 或以上版本。可使用 Codex 随附的 Node.js，Windows 请用 x64 版。无需为闪压申请密钥或绑定银行卡。

## 安装或升级

把下面这段话复制给可以执行本机命令的 Codex。

> 请从 https://github.com/Emanshe/shanya-codex-plugin 添加或刷新插件市场，安装或升级 shanya@shanya-plugins 独立版。用 Node.js 运行插件自带的 compress.mjs --check --offline，确认独立引擎可用。

也可以在 Codex 的插件目录中选择「添加市场」，从仓库添加 `Emanshe/shanya-codex-plugin`，再选择 **Shanya 闪压** 安装。如果使用支持插件的 Codex CLI，可以运行以下命令。

```sh
codex plugin marketplace add https://github.com/Emanshe/shanya-codex-plugin.git
codex plugin add shanya@shanya-plugins
codex plugin list --marketplace shanya-plugins --json
```

## 开始使用

新建会话，选择「Shanya 闪压」，指定允许处理的文件或文件夹。

- 用闪压压缩这个目录，保留子目录结构，列出仍超过 500 KB 的图片。
- 分别压缩这三份 PDF，告诉我每份节省了多少空间。

支持静态 PNG、JPEG、WebP 和单份 PDF。默认使用平衡档，可能有损。体积上限用于检查结果，不能保证每份文件都达标。动图、符号链接和隐藏目录会跳过。脚本不将素材上传至压缩服务，文件路径和压缩统计会出现在 Codex 的工具输出中。

## 离线使用与更新

处理图片时默认每天从 hunter-codex.com 检查一次图片引擎更新。新引擎通过数字签名验证和自检后才会启用。断网时仍可使用本地引擎。要求「完全离线压缩」即可让助手跳过联网检查。更新服务器不会收到素材、文件名或路径。PDF 工具随插件更新，macOS 13、14 使用 PDFKit 兼容模式，PDF 压缩幅度可能较小。

第三方组件许可见 [NOTICES](plugins/shanya/runtime/NOTICES.txt)。

更新插件本体（包括 PDF 工具）时，请刷新 GitHub 市场并安装新版，然后新建会话。插件列表会显示当前安装的版本。

```sh
codex plugin marketplace upgrade shanya-plugins
codex plugin add shanya@shanya-plugins
codex plugin list --marketplace shanya-plugins --json
```

通过本地 ZIP 安装的用户可以下载新版 ZIP，解压到原来注册的市场目录，再运行 `codex plugin add shanya@shanya-local`。

## 卸载

卸载插件后会保留已压缩的文件。

```sh
codex plugin remove shanya@shanya-plugins
codex plugin marketplace remove shanya-plugins
```

更新缓存可手动删除，macOS 位于 ~/Library/Caches/ShanyaCodex，Windows 位于 %LOCALAPPDATA%\ShanyaCodex。
