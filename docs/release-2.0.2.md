# Cozy Read Aloud 2.0.2

**Change voices without leaving the document.** Use **Choose voice** next to playback speed, or open **More** in a narrow pane. For engines with a preset list, the new voice applies to newly synthesized audio. Playing and buffered audio keep their original voice. BYOK voice changes still require confirmation in settings.

- **PDF reading:** Better grouping of numbered, multi-line and conditional equations in Smart mode. Concise mode leaves out detached equation labels while keeping references in prose.
- **Paper layout:** Separate keywords from adjacent abstracts, skip verified labels inside vector figures while keeping captions, and read tables by row when cell boundaries are clear. Partial ranges do not pull in a whole table.
- **Concise math:** Read short numeric choices as alternatives and distinguish parenthesized superscript labels from ordinary powers.
- **MiMo:** Ask for one pass through the text and avoid reusing audio generated with the previous instruction. This does not guarantee the voice service will never repeat words.

Uses [Note Reader Core 0.4.4](https://github.com/laginae/note-reader-core/releases/tag/0.4.4). No separate core installation is required.

## 中文

**在播放条上切换音色。** 点击倍速旁的「选择音色」，窗口较窄时从「更多」进入。支持预设的引擎可直接选音色，新选择从下一次合成开始生效，当前播放和已缓冲的音频保持不变。BYOK 更换音色仍需在设置中确认授权。

- **PDF 公式：** 智能模式更准确地归组带编号的多行公式和条件表达式。简洁模式略过独立排版的公式编号，保留正文中的式号引用。
- **论文版面：** 分开朗读并排的关键词与摘要，跳过可靠识别的矢量图内标签，保留图题。表格边界明确时按行朗读，局部范围不会扩展为整张表。
- **简洁读法：** 数字取值列表按备选值朗读，带括号的单值上标与普通幂次分开处理。
- **MiMo：** 明确要求按顺序朗读一遍，不再复用旧指令生成的语音缓存。不能保证语音服务完全不重复。

已内置核心库 0.4.4，无需单独安装。
