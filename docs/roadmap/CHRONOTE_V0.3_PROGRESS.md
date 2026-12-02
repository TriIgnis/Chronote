# Chronote V0.3 Progress

分支：`chronote-v02`
基线：`ad7837d`
阶段：Phase 0，等待确认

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

## 当前决策

- 继续使用 Electron、Obsidian API 和 CodeMirror 6。
- 主题先做 Paper 和 Midnight，并限制在 Chronote 作用域。
- Phase 1 先重排 Capture UI，不同时引入模板、Slash Menu 或 Mini Mode。
- Slash Menu 先做基础 Markdown 命令，选区工具栏必须先通过可行性测试。
- 模板和剪贴板均采用用户主动触发，不能后台监听。
- Mini Mode 复用同一个 popout 和 EditorView。

## 待用户确认

- [ ] 确认是否按 `CHRONOTE_V0.3_IMPLEMENTATION_PLAN.md` 进入 Phase 1。
- [ ] 确认 Paper/Midnight 作为首批主题。
- [ ] 确认图片粘贴和选区浮动工具栏按计划延后到可行性验证后决定。

## 验收记录

Phase 0 尚未修改运行时代码。文档提交后，下一步只执行 Phase 1，并为每个 Phase 单独提交。Phase 1 以 460 × 420px 为新窗口目标尺寸，保留已有窗口 bounds。
