# Chronote V0.3 Implementation Plan

> **For agentic workers:** Use this plan only after the user confirms Phase 0. Execute each phase in a separate commit and keep the workspace on `chronote-v02`.

**Execution tracking:** Each behavior follows red test, observed failure, implementation and verification. Tasks 1–3 share CaptureView and theme state, so their implementation is committed together at the Phase 1 gate. Phase 1 may only begin after the user reviews and confirms this Phase 0 package.

**Goal:** 在保留 Chronote 现有 Electron、Obsidian、CodeMirror 6、DraftStore 和 ArchiveService 的前提下，建立轻量、温暖、可扩展的快速捕获体验。

**Architecture:** 先在 CaptureView 外围建立局部 Design Tokens、ThemeManager 和稳定的 UI seams，再按阶段增加编辑器命令、模板服务、记录类型和主动剪贴板捕获。窗口生命周期继续由 `main.ts` 管理，编辑器内容继续由 CodeMirror 6 管理，持久化继续由 DraftStore/ArchiveService 管理。新安装或没有已保存尺寸时，Capture 窗口以 460 × 420px 作为目标尺寸，已有用户尺寸优先保留。

**Tech Stack:** TypeScript 4.7.4、Obsidian API、Electron popout、CodeMirror 6、Vitest、现有 CSS tokens。V0.3 不引入 React、TipTap、Tauri 或新的运行时框架。

**Spec:** `docs/reviews/v0.3-competitor-research.md`

## Global Constraints

- 所有工作只在 `chronote-v02` 分支进行。
- 每个 Phase 完成后提交独立 Git commit，并更新 `docs/roadmap/CHRONOTE_V0.3_PROGRESS.md`。
- 保留 `DraftStore`、`ArchiveService`、daily/note/new 三种记录模式、Vault 身份绑定和中文输入法组合输入保护。
- 不覆盖 Vault 中已有笔记，不后台监听剪贴板，不迁移 Electron/Tauri/编辑器框架。
- 新增第三方源码或依赖前必须核对许可证和构建体积。
- 每个行为改动先写失败测试，再写最小实现。

## Phase 0：研究与计划

状态：已完成，等待用户确认。

交付：

- `docs/reviews/v0.3-competitor-research.md`
- 本文件
- `docs/roadmap/CHRONOTE_V0.3_PROGRESS.md`

验证：已核对 Desktop Stickies、Carrot Notes、Jotter、QuickAdd 和 Floating Notes 的源码快照与 MIT 许可证。Desktop Stickies 的旧链接返回 404，已通过 Obsidian 社区插件索引定位到 `springrain1/obsidian-desktop-sticky-notes`。

## Phase 1：Capture UI 2.0

目标：让编辑器成为窗口主体，保留当前保存链路并完成 Paper/Midnight 基础主题。新窗口默认目标尺寸为 460 × 420px，已有 `settings.bounds` 不被覆盖。

**Phase gate:** 完成任务 1–3 后提交 `feat: deliver Chronote V0.3 Capture UI 2.0`，更新进度文档，并等待用户查看 Sandbox 的浅色和深色效果。未获得本阶段确认前不开始 Phase 2。

### Task 1：建立局部 Design Tokens 和主题状态

**Files:**

- Create: `src/theme/DesignTokens.ts`
- Create: `src/theme/ThemeManager.ts`
- Modify: `src/core/types.ts`
- Modify: `main.ts`
- Modify: `styles.css`
- Test: `tests/theme-manager.test.ts`

**Interfaces:**

- `ThemeId = "paper" | "midnight" | "system"`
- `ThemeManager.apply(root: HTMLElement, theme: ThemeId): void`
- `ThemeManager.isTheme(value: unknown): value is ThemeId`
- `CaptureViewSettings.theme: ThemeId`，默认值为 `paper`；`system` 从当前 Obsidian popout 窗口继承主题变量

- [x] 写测试，验证未知主题回退为 `paper`，切换只修改 Chronote 根节点的 `data-theme`，并且 `system` 模式清除局部颜色覆盖。
- [x] 运行 `npm test -- tests/theme-manager.test.ts`，确认测试先失败。
- [x] 实现局部 Paper/Midnight token 和主题管理，`system` 模式继承 Obsidian 主题，不读取或写入 Obsidian 全局主题变量。
- [x] 运行测试、`npm run build` 和 `git diff --check`。

### Task 2：重排 CaptureView 静态布局

**Files:**

- Modify: `src/capture.ts`
- Modify: `main.ts`
- Modify: `src/window/WindowBounds.ts`
- Modify: `styles.css`
- Modify: `tests/capture-view.test.ts`
- Test: `tests/window-bounds.test.ts`

**Interfaces:**

- 顶部保留品牌、目标和设置入口。
- 编辑器继续挂载在 `.chronote-editor`。
- 底部增加记录类型入口、模板入口占位状态、保存目标、保存状态和归档按钮。
- 新窗口无已保存 bounds 时使用 460 × 420px，保留 Obsidian 提供的当前位置；已有 `settings.bounds` 时继续使用已保存的位置和尺寸。

- [x] 写失败测试，验证编辑器、保存状态、目标、记录类型入口和模板入口存在于同一 Capture card。
- [x] 运行指定测试确认失败。
- [x] 在 `tests/window-bounds.test.ts` 增加新窗口默认尺寸及已有 bounds 优先的测试，并确认失败。
- [x] 在 `src/window/WindowBounds.ts` 提供纯 bounds 选择逻辑，并在 `main.ts` 的窗口显示路径中使用它，保证新窗口采用 460 × 420px 且已有用户尺寸不变。
- [x] 用现有 DOM 工厂调整布局，保持 CodeMirror `EditorView`、焦点和归档逻辑不变。
- [x] 增加 Paper/Midnight 的浅色、深色卡片和编辑区样式，保留 reduced-motion。
- [ ] 运行完整 Vitest、构建和 Windows Sandbox popout 检查。全量测试和构建已通过，Sandbox 文件已更新；当前 Obsidian 窗口无法由桌面自动化激活，实机视觉检查待重新加载后完成。

### Task 3：完善设置入口和状态反馈

**Files:**

- Modify: `src/capture.ts`
- Modify: `src/core/types.ts`
- Modify: `tests/capture-view.test.ts`
- Modify: `README.md`

- [x] 写测试，验证主题切换、归档后自动收起、悬浮球设置仍在弹窗内部可用。
- [x] 运行测试确认失败。
- [x] 增加主题选择和状态说明，失败时恢复控件值，不改变已有设置键。
- [x] 运行完整测试。

## Phase 2：Design System 文档与主题完善

目标：提供可直接浏览的静态设计参考页，并让实际 Capture UI 使用同一套 token。

**Phase gate:** 文档页可运行且 UI token 与代码实现匹配后提交 `feat: deliver Chronote V0.3 Design System`，更新进度文档并等待用户验收。

### Task 4：建立浏览型设计系统页面

**Files:**

- Create: `docs/design-system/colors.html`
- Create: `docs/design-system/typography.html`
- Create: `docs/design-system/components.html`
- Create: `docs/design-system/capture-window.html`
- Create: `docs/design-system/floating-ball.html`
- Create: `docs/design-system/motion-system.html`

- [ ] 用静态 HTML 展示 Paper/Midnight 色板、字号、按钮、输入、popover、状态、Capture card、悬浮球和 motion token。
- [ ] 页面只引用文档内 CSS，不成为插件运行时依赖。
- [ ] 用浏览器或本地静态服务器检查每页能打开，检查深色、浅色和 reduced-motion 样例。
- [ ] 提交 `docs: add chronote design system pages`。

### Task 5：统一组件样式

**Files:**

- Modify: `styles.css`
- Modify: `desktop/ball.css`
- Modify: `src/capture.ts`
- Modify: `desktop/ball.html`
- Modify: `tests/ball-gesture.test.ts`

- [ ] 以 token 统一 Button、IconButton、Input、Dropdown、Popover、StatusIndicator 的状态。
- [ ] 保持悬浮球现有 click/drag、connecting、opening、closing 协议。
- [ ] 检查键盘焦点、对比度、reduced-motion 和 Windows Sandbox 外观。
- [ ] 提交 `style: align capture and ball components`。

## Phase 3：编辑器体验

目标：在 CodeMirror 6 中增加基础 Slash Menu，并评估轻量选区工具栏。

**Phase gate:** Slash Menu 与基础 Markdown 命令需通过自动化测试及 Windows Sandbox IME/键盘验证后提交 `feat: deliver Chronote V0.3 editor experience`。选区工具栏若未通过焦点/选区 Spike，则在进度文档说明并跳过对应实现任务。

### Task 6：CodeMirror Slash Menu Spike

**Files:**

- Create: `src/editor/SlashMenu.ts`
- Modify: `src/capture.ts`
- Modify: `tests/capture-view.test.ts`

**Interfaces:**

- `SlashCommandItem { id: string; label: string; aliases: string[]; apply(view: EditorView): boolean }`
- `slashMenuExtension(items: readonly SlashCommandItem[]): Extension`

- [ ] 先写失败测试，验证输入 `/` 显示菜单、上下移动选择、Enter 插入基础 Markdown、Escape 关闭。
- [ ] 运行测试确认失败。
- [ ] 只实现 Heading 1/2、Bullet List、Todo List、Quote、Code Block、Divider 六项。
- [ ] 菜单只在 CodeMirror 当前文档中操作，不改变 DraftStore 接口。
- [ ] 对 compositionStarted、event.isComposing 和 keyCode 229 增加测试。
- [ ] 运行完整测试和真实 Sandbox 输入检查，提交 `feat: add markdown slash menu`。

### Task 7：基础编辑器增强

**Files:**

- Modify: `src/editor/inline-preview.ts`
- Modify: `src/editor/inline-preview.css`
- Modify: `src/capture.ts`
- Modify: `tests/capture-view.test.ts`

- [ ] 写失败测试，覆盖任务清单、引用、代码块、链接和图片 Markdown 的源文档保持。
- [ ] 完善图片语法的稳定显示策略，不能在没有资源解析上下文时隐藏用户内容。
- [ ] 保留撤销、重做、Tab 缩进、中文输入和原始 Markdown 存储。
- [ ] 运行测试、Sandbox 长文档检查和构建，提交 `feat: refine markdown capture editing`。

### Task 8：选区工具栏可行性评估

- [ ] 先在独立测试中验证 CodeMirror 选区坐标、浮层定位、点击后选区恢复和 Escape 关闭。
- [ ] 若测试无法稳定证明焦点与选区保持，只记录结论并不引入运行时代码。
- [ ] 若可行，仅实现 Bold、Italic、Strike、Code、Link 五项并提交独立 commit。

## Phase 4：Smart Capture

目标：增加少量显式、可逆、不会绕过 ArchiveService 的捕获辅助。

**Phase gate:** 记录类型、模板和剪贴板作为三个独立行为分别测试，合并前验证 ArchiveService 幂等、归档失败恢复和用户数据安全，提交 `feat: deliver Chronote V0.3 Smart Capture`。

### Task 9：记录类型

**Files:**

- Create: `src/capture/RecordType.ts`
- Modify: `src/core/types.ts`
- Modify: `src/storage/PluginDataStore.ts`
- Modify: `src/capture.ts`
- Test: `tests/record-type.test.ts`

**Interfaces:**

- `RecordTypeDefinition { id: string; label: string; builtIn: boolean }`
- `BUILTIN_RECORD_TYPES: readonly RecordTypeDefinition[]`，包含空白、Work、Research、Experiment、Idea、Learning、Meeting 和 Life。
- `normalizeRecordTypes(value: unknown): RecordTypeDefinition[]`，返回内置类型加去重后的有效自定义类型。
- 自定义类型通过现有 `PluginDataStore.get/update` 持久化，不新增第二份设置文件。

- [ ] 支持 Work、Research、Experiment、Idea、Learning、Meeting、Life 和空白默认值。
- [ ] 支持用户添加、重命名和删除自定义类型，记住上次选择，允许关闭 YAML 元数据，默认不改变归档正文格式。
- [ ] 运行测试和数据迁移测试，提交 `feat: add optional capture types`。

### Task 10：模板服务

**Files:**

- Create: `src/templates/TemplateManager.ts`
- Create: `src/templates/TemplateRenderer.ts`
- Modify: `src/capture.ts`
- Modify: `src/core/types.ts`
- Test: `tests/template-renderer.test.ts`

**Interfaces:**

- `TemplateContext { date: string; time: string; vaultName: string; recordType: string }`
- `TemplateDefinition { id: string; label: string; source: "builtin" | "vault"; path?: string; content?: string }`
- `TemplateRenderer.render(source: string, context: TemplateContext): string`
- `TemplateManager.list(): Promise<readonly TemplateDefinition[]>`，同时返回内置模板和已导入的仓库 Markdown 模板。

- [ ] 内置 Work Log、Research、Experiment、Learning 模板，空白内容仍是默认。
- [ ] 只支持日期、时间、仓库名和记录类型变量。
- [ ] 模板插入通过 CodeMirror transaction 写入编辑器，保留撤销和草稿保存。
- [ ] 支持用户从 Obsidian 模板目录导入 Markdown 模板，并将导入路径以仓库相对路径保存。
- [ ] 模板路径只允许仓库相对路径，导入前检查目标为 Markdown 文件。
- [ ] 运行测试，提交 `feat: add capture templates`。

### Task 11：主动剪贴板捕获

**Files:**

- Create: `src/clipboard/ClipboardCapture.ts`
- Modify: `src/capture.ts`
- Test: `tests/clipboard-capture.test.ts`

- [ ] 只有用户点击菜单入口时读取文本或 URL。
- [ ] 将剪贴板内容插入当前选区，不创建后台监听器。
- [ ] 对权限拒绝、空剪贴板和文本过长保留当前内容并显示错误状态。
- [ ] 运行测试和 Windows Sandbox 手动粘贴验证，提交 `feat: add explicit clipboard capture`。

## Phase 5：Mini Mode

目标：在同一 popout 内折叠窗口，保留内容、草稿和窗口 bounds。

**Phase gate:** 必须验证窗口快速打开/收起中断、Mini Mode 重开、草稿恢复和恢复尺寸一致，提交 `feat: deliver Chronote V0.3 Mini Mode`。

### Task 12：Mini Mode 状态机

**Files:**

- Modify: `main.ts`
- Modify: `src/capture.ts`
- Modify: `src/core/types.ts`
- Modify: `src/window/WindowBounds.ts`
- Test: `tests/popout-reopen.test.ts`

- **Interfaces:**

  - `CapturePresentation = "full" | "mini"`
  - `CaptureViewSettings.miniMode: boolean`，默认 `false`，与现有 `CaptureState.phase` 分开持久化。
  - `CaptureView.setMiniMode(enabled: boolean): void`

- [ ] 将 `full`/`mini` 作为窗口内容呈现状态，继续保留现有 `closed`/`opening`/`open`/`closing` 原生窗口阶段，不把两套状态合并。
- [ ] Mini Mode 只保存一次完整 bounds，进入时保存标题栏高度，退出时恢复原尺寸。
- [ ] 切换时不销毁 EditorView，不清空 DraftStore，不改变归档目标。
- [ ] Mini Mode 不改变悬浮球的 `opening`、`open` 和 `closing` 状态协议，快速切换或窗口动画中断后恢复到最近一次有效的呈现状态。
- [ ] 运行快速切换、关闭重开和归档失败测试，提交 `feat: add capture mini mode`。

### Task 13：Mini Mode UI

**Files:**

- Modify: `styles.css`
- Modify: `src/capture.ts`
- Modify: `tests/capture-view.test.ts`

- [ ] Mini Mode 只展示品牌、状态、展开和归档入口。
- [ ] 保留拖动区域、键盘 Escape、归档后自动收起和焦点恢复。
- [ ] 运行 Windows Sandbox 实际窗口测试，提交 `style: polish capture mini mode`。

## Phase 6：质量验收和发布

**Phase gate:** Windows 与 Ubuntu X11 实测、Wayland 限制记录、全量测试和双平台构建全部完成后更新验收记录，提交独立测试/文档 commit，并推送 `chronote-v02`。

### Task 14：自动化回归

- [ ] 运行 `npm test`，覆盖当前全部测试和 V0.3 新测试。
- [ ] 运行 `npm run build`。
- [ ] 分别运行 `node --check desktop/main.js`、`node --check desktop/connection.js`、`node --check desktop/preload.js` 和 `node --check desktop/ball.js`，避免 Node 只检查命令行中的第一个文件。
- [ ] 运行 `git diff --check`。
- [ ] 运行 Windows x64 和 Linux x64 companion build。
- [ ] 提交 `test: cover chronote v0.3 capture flows`。

### Task 15：真实桌面验收

- [ ] Windows 验证打开、聚焦、Live Preview、模板、剪贴板、归档、Mini Mode、重开和状态同步。
- [ ] Ubuntu X11 验证悬浮球、透明度、置顶、Mini Mode 和编辑器输入。
- [ ] Ubuntu Wayland 记录原地过渡、定位、拖动和置顶限制。
- [ ] 浅色、深色、中文输入法、粘贴、撤销重做和减少动态效果各保存可复现结果。
- [ ] 更新 `docs/roadmap/CHRONOTE_V0.3_PROGRESS.md` 和最终验收报告，提交 `docs: record chronote v0.3 verification`。
