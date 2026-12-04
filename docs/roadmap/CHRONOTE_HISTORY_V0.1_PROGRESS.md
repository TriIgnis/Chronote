# Chronote History V0.1 Progress

分支：`chronote-v02`

## H1：History 数据层

- [x] 用 Chronote UUID 注释识别记录边界，正文中的 Markdown 标题保留在当前记录内。
- [x] 解析标题、摘要、内容、文件路径、行号、字符偏移、日期、时间和搜索文本。
- [x] 从每日日志文件名与 Chronote 新建笔记文件名推断有依据的日期。
- [x] 旧版指定笔记记录没有完整日期时保留未知日期。
- [x] 为新归档写入可选 ISO 时间注释，并保留 UUID 幂等标记。
- [x] DraftStore 在归档重试时保留原始目标、墙上时钟时间和 ISO 时间。
- [x] 使用一次性分批 Markdown 扫描构建内存索引，并监听 Vault 创建、修改、重命名和删除事件。
- [x] 按 UUID 去重，跨文件副本使用文件路径确定性选择。
- [x] 删除事件使进行中的读取失效，暂时读取失败时保留最近一次有效记录。
- [x] 以测试覆盖旧数据兼容、增量索引、重复 UUID、失败重试和监听清理。

自动化测试和插件构建结果记录在该阶段提交中。Windows 与 Ubuntu 的 Obsidian 实机验收尚未执行。

## H2：Timeline UI

- [x] 独立 History Workspace View、打开命令和 Capture 入口。
- [x] 按日期分组、时间排序、快速日期筛选和滚动分页。
- [x] Paper/Midnight/System 样式及加载、空、错误状态。

## H3：搜索、阅读与原文定位

- [x] 多关键词全文搜索、匹配上下文与结果高亮、日期快捷筛选和自定义日期范围。
- [x] MarkdownRenderer 只读详情、复制和返回时间线。
- [x] 重新读取源文件并按 UUID 确认后定位原始 Markdown。
- [x] Ctrl/Cmd+F、方向键、Enter 与 Escape 搜索交互。

History V0.1 自动化验收记录在阶段提交中。Windows 实机界面加载和 Ubuntu 桌面验收仍需分别验证。
