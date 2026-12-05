# Chronote

Chronote 是 Obsidian 桌面端悬浮记录工具，用于快速记录工作流和想法。记录保存在当前 Vault 中，并可通过 History 时间线搜索和找回。Chronote 使用 MIT 许可证，许可文本和上游版权信息见 [LICENSE](LICENSE)。

## 效果展示

桌面悬浮球常驻在其他窗口上方，轻呼吸提示待机状态，点击即可打开速记窗口。

<p align="center">
  <img src="docs/reviews/assets/chronote-v021-motion.gif" alt="Chronote 桌面悬浮球的呼吸、悬停和状态反馈动画" width="520">
</p>
<p align="center"><sub>Windows 11 · 悬浮球待机与交互状态</sub></p>

速记窗口提供 Paper 暖纸和 Midnight 暖夜主题，也可跟随 Obsidian 外观。

<p align="center">
  <img src="docs/reviews/assets/chronote-fluid-light.png" alt="Chronote Paper 暖纸主题速记窗口" width="49%">
  <img src="docs/reviews/assets/chronote-fluid-dark.png" alt="Chronote Midnight 暖夜主题速记窗口" width="49%">
</p>

## 桌面常驻悬浮球

Chronote 包含一个独立的桌面悬浮球伴随程序。启动后，悬浮球保持在桌面上方；左键点击打开或隐藏记录窗口，按住拖动可移动，右键可退出。位置会自动记住。记录窗口及笔记仍由当前 Obsidian 仓库的 Chronote 插件提供。

- Windows x64：构建后运行 `dist/desktop/Chronote-win32-x64/Chronote.exe`。如需以后快速启动，可创建开始菜单快捷方式。
- Ubuntu x64：构建后运行 `dist/desktop/Chronote-linux-x64/Chronote`（在 Linux 上需要有执行权限）。

点击时，如果本机插件没有响应，悬浮球尝试通过 `obsidian://` 启动 Obsidian 并等待插件；需在目标仓库提前安装并启用 Chronote。由插件启动的悬浮球绑定当前仓库并使用实际端口；同一仓库的端口发生变化时会更新连接，其他仓库不能静默接管它。切换到其他仓库时请先退出悬浮球，再从目标仓库启动。手动启动且尚未绑定仓库时默认连接 `127.0.0.1:51235`，也可用 `CHRONOTE_PORT` 指定端口；记录窗口会显示实际仓库名称。

升级时请先退出旧悬浮球，并同时更新插件和桌面伴随程序。旧版伴随程序没有仓库绑定能力。

打开 Chronote 记录窗口，点击右侧齿轮即可设置悬浮球程序路径、随 Obsidian 启动、呼吸效果和边缘吸附。呼吸默认开启，边缘吸附默认关闭。窗口置顶、标签栏、透明度和动效也在同一面板调整。动效默认跟随系统的减少动态效果偏好，关闭动效时悬浮球和速记卡片即时切换状态。路径保存在仓库插件设置中。如果仓库配置会同步到其他设备，请为每台电脑填写本机的程序路径。悬浮球可通过右键或托盘菜单退出。Linux 的托盘、置顶和定位支持取决于桌面环境。Wayland 下速记卡片使用原地过渡。Ubuntu X11 和 Wayland 的桌面验收仍待完成。

在齿轮的「记录窗口」区域可以选择跟随 Obsidian 主题、Paper 暖纸或 Midnight 暖夜。独立主题只作用于 Chronote 速记窗口。新建窗口的初始目标尺寸为 460 × 420px，已记忆的窗口尺寸会继续保留。

Chronote 的组件、颜色、字体、捕获窗口、悬浮球和动效设计展示页位于 [`docs/design-system/`](docs/design-system/colors.html)。这些静态页面可直接用浏览器打开，不属于插件运行时资源。

从源码构建桌面程序：

```sh
cd desktop
npm ci
npm run build:win   # 或 npm run build:linux
```

## 安装

1. 先按下方「从源码构建」生成 `main.js`，然后将 `main.js`、`manifest.json` 和 `styles.css` 复制到 Obsidian 仓库的 `.obsidian/plugins/chronote/` 目录。
2. 重启 Obsidian，进入「设置 → 第三方插件」，关闭安全模式（如有提示），启用 **Chronote**。
3. 点击左侧的铅笔图标，或在命令面板执行「Chronote：打开或隐藏悬浮记录」。在「设置 → 快捷键」中可为该命令设置 Obsidian 内快捷键。

需 Obsidian 桌面版 1.5.7 或更新版本。插件声明为仅桌面端。Ubuntu 桌面环境和窗口管理器对置顶、透明度、定位及焦点的支持可能不同，尤其是 Wayland；请在目标环境实际确认。完整审计、UI 设计、动画协议和验证记录见 [`docs/reviews/v0.2-fluid-ui-motion.md`](docs/reviews/v0.2-fluid-ui-motion.md)。

## 使用

点击速记卡片之外的窗口或按 `Esc` 即可收起。卡片顶部的标题区域可以拖动，齿轮用于打开设置。

输入内容后会自动保存草稿，状态栏显示保存结果。点击「归档」或按 `Ctrl+Enter`（macOS 为 `⌘+Enter`）才会写入正式笔记。归档成功后显示目标路径；失败时保留内容。重新打开窗口时会恢复未归档草稿。输入停止约 700 毫秒后才写入草稿，突然断电或强制结束应用时，最后尚未写入的内容仍可能丢失。

速记卡片顶部的历史图标，或命令面板中的「Chronote：打开 Chronote History」，会打开独立的历史窗口。History 从 Vault 中带有 Chronote UUID 标记的 Markdown 记录构建时间线，支持快捷日期筛选、自定义日期范围、多关键词全文查找、匹配上下文、只读 Markdown 阅读和打开原文。旧的指定笔记记录缺少完整日期时会显示「日期未知」。

在速记窗口中打开「齿轮 → 记录窗口 → 归档后自动收起」，即可在归档成功后自动收起窗口。此设置默认关闭。

在「设置 → Chronote」选择记录模式：

- **日志：每天一个文件**：默认写入 `Chronote/Logs/YYYY-MM-DD.md`，每天自动使用新文件。
- **追加到指定笔记**：输入仓库内路径或点击「选择笔记」搜索已有笔记；目标不存在时自动创建。
- **每次新建笔记**：默认在 `Chronote/Notes` 下创建以本地日期时间和唯一标识命名的笔记。

日志和指定笔记每次以 `## HH:mm:ss` 标题追加记录，不覆盖原有内容。每条记录前有一条不可见的 Markdown 注释，用于在失败重试时识别已归档内容；请保留它以避免重试产生重复记录。草稿保存在插件数据中，与正式笔记分开；如果仓库配置会同步到其他设备，草稿也可能随之同步。所有路径相对于当前 Obsidian 仓库根目录；可在设置中修改。首次保存时会创建必要的文件夹。Obsidian 的同步和备份设置仍适用。

## Windows / Ubuntu 全局快捷键

Obsidian 内快捷键需要 Obsidian 处于活动状态。需要跨应用使用时，让系统快捷键或启动器运行本机命令。Obsidian 必须已经运行且 Chronote 已启用：

- Windows：运行 `scripts/chronote-toggle.bat`，可通过 AutoHotkey 等工具绑定快捷键。
- Ubuntu：给 `scripts/chronote-toggle.sh` 执行权限（`chmod +x scripts/chronote-toggle.sh`），在桌面环境的键盘快捷键设置中绑定这个脚本的绝对路径；需安装 `curl`。

脚本调用 `http://127.0.0.1:51235/toggle`。端口可在插件设置中更改；如果启动时端口已占用，插件会自动选择下一个端口并提示，此时请把脚本环境变量 `CHRONOTE_PORT` 设置为实际端口。接口只接受本机直接发出的指定请求，并拒绝带浏览器来源信息的请求；目前还没有本机令牌认证，其他本地程序仍可触发窗口。多仓库同时运行时，请确认脚本端口对应正确的仓库。

也可调用 `obsidian://chronote`，具体如何绑定到系统快捷键由操作系统或启动器决定；协议可能使 Obsidian 主窗口获得焦点。

## 从源码构建

需要 Node.js 和 npm。在项目目录运行：

```sh
npm ci
npm test
npm run build
```

将构建生成的 `main.js` 与 `manifest.json`、`styles.css` 放入插件目录。原项目依赖使用 `legacy-peer-deps`，配置已保留在 `.npmrc`。
