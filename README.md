# 闪压 · Codex 插件

用一句话批量压缩本机图片和 PDF。闪压会保留原件，只把变小的文件按原格式另存到新的 `Shanya-…` 文件夹。

## 安装

在 macOS 或 Windows 上准备好 [闪压桌面版](https://github.com/Emanshe/shanya-image-compressor/releases) 1.3.70 及以上版本、[Node.js](https://nodejs.org/) 18 及以上版本和支持插件的 Codex。压缩在本机完成，无需单独申请 API 密钥。

把下面这段话复制给能使用本机终端的 Codex 即可。

> 请从 https://github.com/Emanshe/shanya-codex-plugin 添加插件市场，安装并启用 shanya@shanya-plugins，检查本机闪压和 Node.js，并告诉我是否安装成功。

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

## 更新与卸载

刷新本仓库的目录后，可在插件管理界面检查更新。

```sh
codex plugin marketplace upgrade shanya-plugins
```

如需卸载，依次执行以下命令。保留闪压桌面程序和已压缩的文件。

```sh
codex plugin remove shanya@shanya-plugins
codex plugin marketplace remove shanya-plugins
```
