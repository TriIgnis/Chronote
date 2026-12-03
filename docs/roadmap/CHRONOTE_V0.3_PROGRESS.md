# Chronote V0.3 Progress

分支：`chronote-v02`
基线：`ad7837d`
阶段：Phase 1，代码实现已完成，等待 Sandbox 实机视觉验收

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
- [x] 全量测试 82 项通过，插件构建和 4 个桌面脚本语法检查通过。

## 当前决策

- 继续使用 Electron、Obsidian API 和 CodeMirror 6。
- 主题先做 Paper 和 Midnight，并限制在 Chronote 作用域。
- Phase 1 先重排 Capture UI，不同时引入模板、Slash Menu 或 Mini Mode。
- Slash Menu 先做基础 Markdown 命令，选区工具栏必须先通过可行性测试。
- 模板和剪贴板均采用用户主动触发，不能后台监听。
- Mini Mode 复用同一个 popout 和 EditorView。

## 待用户确认

- [ ] 重新加载 Obsidian Sandbox 中的 Chronote，确认 Paper 和 Midnight 浅色/深色表现及布局。
- [ ] 确认图片粘贴和选区浮动工具栏按计划延后到可行性验证后决定。

桌面自动化工具无法激活当前 Obsidian 窗口，因此安装文件已更新，但尚未重新加载运行中的插件，也未完成实机视觉检查。Sandbox 的 `data.json` 保持原样。

## 验收记录

Phase 1 保留现有保存和窗口生命周期，尚未进入 Phase 2。
