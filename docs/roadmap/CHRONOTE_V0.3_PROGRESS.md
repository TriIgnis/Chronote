# Chronote V0.3 Progress

分支：`chronote-v02`
基线：`ad7837d`
阶段：Phase 2，静态页面和组件样式已完成，等待目视验收

## 已完成

- [x] 读取 V0.3 产品需求和实施约束。
- [x] 审计 Chronote 当前悬浮球、popout、CodeMirror、DraftStore、ArchiveService 和测试边界。
- [x] 获取 Carrot Notes、Jotter、QuickAdd、Floating Notes 源码快照。
- [x] 核对五个可访问项目的 MIT 许可证和当前快照 commit。
- [x] 通过 Obsidian 社区插件索引定位 Desktop Stickies 的实际仓库，未进行代码复用。
- [x] 完成竞品研究报告。
- [x] 完成 V0.3 分阶段实施计划。
- [x] 自审计划的默认窗口尺寸、自定义记录类型与模板覆盖、Mini Mode 状态边界和逐文件语法检查命令。
- [x] 补齐 460 × 420px 窗口默认值的代码入口、bounds 优先规则和单元测试追踪项。
- [x] 实现 Paper、Midnight 和跟随 Obsidian 的速记主题，主题变量局限于 Chronote 窗口。
- [x] 调整 Capture 卡片布局并保留 CodeMirror、DraftStore 和 ArchiveService 流程。
- [x] 将新窗口默认目标尺寸调整为 460 × 420px，保留已有窗口 bounds。
- [x] 在速记设置中加入主题选择，归档与悬浮球设置继续可用。
- [x] 为 Paper/Midnight 的保存成功状态加入局部高对比度颜色，system 继续继承 Obsidian 状态色。
- [x] 更新 Sandbox 仓库中的 `main.js`、`styles.css` 和 `manifest.json`，未修改 `data.json`。
- [x] Phase 1 全量测试 82 项通过，插件构建和 4 个桌面脚本语法检查通过。
- [x] 建立 Colors、Typography、Components、Capture Window、Floating Ball 和 Motion 六个静态展示页。
- [x] 统一 Capture 与悬浮球交互态样式，补充设置弹窗区域语义和悬浮球状态播报关联。
- [x] 对 Paper/Midnight 正文、辅助、状态文字和主按钮颜色执行对比度检查，均达到 4.5:1。
- [x] Phase 2 自动化测试 83 项通过，插件构建、设计页内部链接/HTML/CSS 解析和格式检查通过。
- [x] 修复悬浮球拖动结束事件丢失后无法继续点击的问题，补充同指针恢复、窗口失焦清理和多指针隔离测试。
- [x] 修复悬浮球拖动到屏幕外后启动不可见的问题，限制拖动/恢复位置在显示器工作区，并自动修正旧的越界位置。
- [x] 修复 Windows 高缩放下悬浮球拖动漂移：拖动位置使用 Electron 原生光标坐标，窗口移动和吸附固定指定尺寸，避免 `setPosition()` 反复移动时窗口宽度逐步增长；补充位置与手势回归测试。Electron 35.7.5 在 150% 缩放下重复移动 32 次，窗口保持 76 × 76 DIP 且坐标不漂移。
- [x] 将插件文件同步到两个本地 Obsidian 仓库，并更新已配置悬浮球目录中的 `ball.css` 和 `ball.html`。
- [x] 安装前后核对插件文件与构建产物哈希，确认两个仓库的 `data.json` 均未变化。

## 当前决策

- 继续使用 Electron、Obsidian API 和 CodeMirror 6。
- 主题先做 Paper 和 Midnight，并限制在 Chronote 作用域。
- Phase 1 先重排 Capture UI，不同时引入模板、Slash Menu 或 Mini Mode。
- Slash Menu 先做基础 Markdown 命令，选区工具栏必须先通过可行性测试。
- 模板和剪贴板均采用用户主动触发，不能后台监听。
- Mini Mode 复用同一个 popout 和 EditorView。

## 待用户确认

- [ ] 重新加载 Obsidian Sandbox 中的 Chronote，确认 Paper 和 Midnight 浅色/深色表现及布局。
- [ ] 解锁桌面后在本地浏览器查看六个 Design System 页面，并重启悬浮球检查状态外观。
- [ ] 确认图片粘贴和选区浮动工具栏按计划延后到可行性验证后决定。

桌面自动化工具无法激活当前 Obsidian 窗口，因此安装文件已更新，但尚未重新加载运行中的插件，也未完成实机视觉检查。Sandbox 的 `data.json` 保持原样。

设计系统页面的本地 `file:` 地址被应用内浏览器策略拒绝，且 Windows 桌面仍处于锁屏状态，因此没有完成截图目视检查。六页 HTML、共享 CSS、内部导航目标和 reduced-motion 规则均已静态验证。悬浮球已更新到主仓库 `data.json` 指定的程序目录。

## 验收记录

Phase 2 的静态页面和组件 token 与当前实现保持对应，没有增加运行时依赖，也没有修改悬浮球通信及窗口状态协议。
