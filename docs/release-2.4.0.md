# Cozy Read Aloud 2.4.0

Move between practice sentences, skip a pause, or check the text of a PDF selection before reading.

- Shadowing now has previous/next, pause, skip-wait and exit controls. Recalling a practice preset is optional and never turns on shadowing automatically. Repeats reuse prepared audio. Preparing new text by sentence may increase the initial request count. With no reliable timing, controls use the available audio part.
- Choose up to three additional actions under **More floating control options**. All three slots start empty. Try Replay, Locate and Shadowing.
- Preview the current PDF page or just the selection on your device. Review detected changes where available. This does not start speech or contact a voice provider.
- Improved sentence boundaries, pronunciation expansion, Unicode handling and selection replay. No new permissions.
- During a timed practice pause the highlight stays on the phrase being repeated. The playback time estimate refers to the original text, not all repeats.

[PDF test cases](https://github.com/laginae/note-reader-cosyvoice/blob/2.4.0/docs/pdf-review-2.4.md)

## 中文

跟读时可以切句或跳过等待，也能在朗读前检查 PDF 选区。

- 跟读时可切换上一个和下一个练习单位、暂停、跳过间隔或退出。可选择记住次数和间隔，不自动开启跟读，不保存选区。没有可靠时间戳时按音频小段操作。重复播放复用已准备的音频；逐句准备新文字可能增加首次请求次数。
- 在“更多悬浮按钮选项”中可选配三个附加按钮，默认都不显示。推荐重听、定位、跟读模式。
- 支持在本机预览 PDF 本页或选区，查看能可靠识别的处理示例。预览不启动合成，也不会把文字发给语音服务。
- 修正英文变量、称谓和编号附近的分句，改善特殊字符、术语分段和退出循环后的状态。无新增权限。
- 有时间戳的跟读停顿期间，保留刚读完的句子高亮。剩余时间以原文单遍为准。
