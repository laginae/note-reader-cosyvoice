<img src="docs/images/cozy-cat.png" alt="CozyCat Read Aloud: a cat listening with headphones and an open book" width="88" align="right">

# CozyCat Read Aloud

**Listen to your notes and PDFs without leaving Obsidian.**

Select a passage to hear it read aloud, or pick a chapter from the mini outline and follow the highlight as you listen. You can also listen to HTML files, web pages and saved Copilot chats, or export audio for later.

[Quick start](#quick-start) · [Compare voices](#choose-a-voice-service) · [OpenAI Realtime](#openai-realtime) · [User guide](docs/guide.md) · [Privacy](#privacy)

**Language:** English | [简体中文](README.zh-CN.md) | [Deutsch](docs/i18n/README.de.md) | [Français](docs/i18n/README.fr.md) | [Русский](docs/i18n/README.ru.md) | [한국어](docs/i18n/README.ko.md) | [日本語](docs/i18n/README.ja.md) | [Español](docs/i18n/README.es.md) | [Italiano](docs/i18n/README.it.md) | [Português](docs/i18n/README.pt.md)

[3.3.1](docs/releases/3.3.1.md) · Improved reading position tracking in notes and PDFs. Update in place to keep your settings. [Changelog](CHANGELOG.md)

## Listen to a selection

Open the reading toolbar, select a passage, then choose **Selection only** and press **Play**.

![Open the toolbar, select a paragraph and play it. The paragraph turns yellow as playback starts.](docs/images/cozycat-selection.gif)

[Original 18-second video](docs/media/toolbar-quick-start.mp4) · [Earlier tour with audio](docs/media/cozy-quick-tour.mp4)

## Change chapters from the mini outline

Right-click a heading to **Read this section only** or **Read from this section**. Pause and resume in the outline, even with the playback bar closed.

![Right-click to read a section, pause and resume, double-click a different heading, then unpin the transparent outline.](docs/images/cozycat-mini-outline.gif)

A single click only navigates. To start reading with a double-click, enable **Mini outline → More outline options → Double-click heading to read**. The cat is an optional floating player.

[Full one-minute walkthrough](docs/media/mini-outline-demo.mp4) · [Still preview](docs/media/mini-outline-demo-poster.png) · [How the demos were made](docs/media/README.md)

More ways to start: [Editing Toolbar demo](#editing-toolbar-demo) · [Right-click menu demo](#right-click-menu-demo).

## Quick start

1. **Install the plugin.** In Obsidian on desktop, open **Settings → Community plugins → Browse**. Search for [CozyCat Read Aloud](https://community.obsidian.md/plugins/note-reader-cosyvoice), then click **Install** and **Enable**.
2. **Try a voice.** Have OpenAI API credits? [Set up OpenAI Realtime](#openai-realtime). To listen without a key on Windows or macOS, leave the default system voice selected and click **Test voice** under **Speech engine**. On Linux, configure an engine first.
3. **Listen.** Open a note or a PDF with selectable text. Click the audio icon in the pane header, then **Play** for the whole document. For a passage, select the text, choose **Selection only** beside Play, then press **Play**. If the selection is lost, the plugin asks you to select it again.

Click the audio icon again to hide the toolbar without stopping playback. You can also right-click a heading in the mini outline to start there. Neither option requires another toolbar plugin.

New installations follow Obsidian's interface language when supported. Updates keep your language, engine and permissions. [Manual installation](INSTALL.md)

## Make it fit your reading

- **Listen by chapter.** Pin the mini outline beside your text to navigate, pause and resume. It works without the main toolbar or Floating TOC.
- **Stay with the original.** Highlight the current passage in notes, text PDFs, HTML and web pages. Turn on auto-follow when you want the view to move with reading; use the outline to jump to a section in notes, PDFs and local HTML. Some voices also support [experimental word highlighting](docs/guide.md#word-highlighting), with sentence or passage marks as a fallback.
- **Listen to an answer.** Read the latest reply, recent replies or a question and answer from a **saved Copilot conversation**. This is not automatic narration of streaming chat replies.
- **Listen to a paper.** Start with Everyday reading for the main text. Switch to **Reading content → Academic detail** for formula structure and table labels. You can also simplify formulas, skip long tables, group citations and filter PDF headers, footers and footnotes.
- **Take the audio with you.** Export the whole document, a selection or the remaining text after reviewing the scope and destination. Supported output formats depend on the engine.
- **Practice a passage.** Use [Shadowing](docs/guide.md#shadowing) to repeat sentences or a selection, with time to speak between repeats.

**Source notes:** Ordinary PDF reading uses selectable text. For scanned PDFs and text in PNG/JPEG/WebP images, enable the optional [local OCR helper](docs/local-ocr.md), recognize a page range, review the text and read it aloud. OCR models load only when requested; source-image highlighting is not yet supported. Local HTML's original-page controls require **HTML Reader**; web pages use Obsidian **Web viewer**. Highlighting and inferred outlines depend on source structure. Sentence-level highlighting requires reliable timing; other engines highlight segments.

**OCR platforms:** Windows x64 is packaged and validated. macOS/Linux source builds are theoretically feasible but untested by this project; advanced users must build and validate them independently. See the [platform notes and privacy-safe issue reporting guide](docs/local-ocr.md#macos--linux-untested-source-builds).

## Choose a voice service

| What you want | Voice service | What you need |
| --- | --- | --- |
| Listen on your computer without an API key | [System speech](docs/guide.md#system-speech) | A compatible voice installed on Windows or macOS |
| Use your OpenAI API credits | [OpenAI Realtime (experimental)](#openai-realtime) | An OpenAI API key, available credit and model access |
| Try Chinese or English voices | [Xiaomi MiMo](docs/guide.md#xiaomi-mimo) | A regular MiMo API key |
| Try online voices without a key | [Edge TTS](docs/guide.md#edge-tts) | The third-party `edge-tts` helper |
| Compare providers | [OpenRouter TTS](docs/guide.md#openrouter) | An OpenRouter key and credit. Only zero data retention (ZDR) routes are used. |
| Run a voice model locally | [Local CosyVoice](docs/local-cosyvoice-setup.md) | A local runtime, model and wrapper script |
| Use an existing Microsoft cloud resource | [Azure Speech](docs/reference.md#configure-microsoft-azure-speech) | A Speech resource, region and key |
| Connect a speech server running on this computer | [Local server](docs/guide.md#local-speech-server) | An OpenAI-compatible speech endpoint with MP3 output. A key is optional. |
| Connect another speech API | [Other APIs (BYOK)](docs/guide.md#other-speech-apis) | A supported speech service, model, voice and key |

### OpenAI Realtime

This experimental option requires an API key, model access and API credit. Test a short sample before reading a long document. [Setup, billing and limitations](docs/guide.md#openai-realtime).

## More ways to listen

[Playback and shortcuts](docs/guide.md#reading-controls) · [Mini outline settings](docs/guide.md#mini-outline-and-floating-playback-controls) · [Configure the context menu](docs/guide.md#context-menu-and-floating-toolbar)

### Floating playback demo

<details>
<summary>Show demo</summary>

**Keep listening without opening the main playback bar.** Hover to reveal Stop and the optional Back/Forward 5 seconds, pause or resume, then move away to leave just one small button.

[![Hover over the floating player, pause, seek backward and forward five seconds, resume, hide the extra controls and stop](docs/images/floating-controls-demo.gif)](docs/media/floating-controls-demo.mp4)

[Watch the 33-second walkthrough (silent MP4)](docs/media/floating-controls-demo.mp4) · [Still preview](docs/media/floating-controls-demo-poster.png) · [Recording details](docs/media/README.md#floating-playback-demo)

Enable **Playback and interface > Reading shortcuts > Floating playback controls**, then **More floating control options > Show 5-second seek buttons** to match this demo. Both are off by default; Stop is enabled within the floating controls by default. The recording begins with reading already in progress and uses public sample text with local system speech. These controls do not start a new reading session.

</details>

<details>
<summary>Optional cat styles</summary>

**An optional orange cat.** Turn on **Floating playback controls**, then open **More floating control options → Floating playback button style**. Choose **Orange cat · Static** or **Orange cat · Animated**. The cat listens with eyes closed and opens them when paused. The headphones stay still when reduced motion is enabled. The standard icon remains the default.

**Full-body orange cat.** Under More floating control options select the full-body style. Choose 48, 64 or 80 px, adjust the motion, allow dragging or rest after a 30-second pause. Dragging is off by default.

<img src="docs/images/full-cat-demo.gif" width="336" alt="The orange cat listens, opens its eyes on pause, then rests on the book in light and dark themes">

Light and dark backgrounds, with the playback indicator on the right. The demo shortens the wait. With rest enabled, the cat settles down after 30 seconds on pause.


</details>

### Editing Toolbar demo

<details>
<summary>Show demo</summary>

Select a passage, then click the speaker icon to read the selection. This demo uses the optional **Editing Toolbar** plugin in its selection-following layout, with **Floating toolbar reading icon** enabled in CozyCat Read Aloud.

![Select a passage and click the Editing Toolbar speaker to start reading and highlight the text](docs/images/editing-toolbar-demo.gif)

</details>

### Right-click menu demo

<details>
<summary>Show demo</summary>

Select text and choose **Read selected text**, or place the cursor and choose **Read aloud from here** to continue to the end. This Markdown Live Preview demo does **not** require Editing Toolbar.

![Open the right-click menu to read selected text, then start reading from a cursor position](docs/images/context-menu-demo.gif)

These silent loops are real recordings with public sample text and local system speech. Menus are held open before clicking; the pale-yellow cue marks a click. [Recording details](docs/media/README.md#selection-and-context-menu-demos).

</details>

<details>
<summary>Player and settings screenshots</summary>

Public demonstration rendered from the current plugin's interface code, with sample text and an empty API-secret selection. Obsidian theme details can vary.

![Voice reader controls](docs/images/reader-controls.png)

**Voice setup:** engine selection, online consent and the default MiMo voice.

![Voice engine settings](docs/images/settings-engine.png)

**Reading preferences:** expand the academic reading preview to compare simple functions, intervals and table headers. It formats fixed examples locally without reading notes or calling speech services.

![Local academic reading preview](docs/images/settings-reading.png)

![Full voice setup tab with a public example and no credential](docs/images/plugin-settings.png)


</details>

## Privacy

Use an installed offline voice or a trusted local model to keep text on your computer. Online speech sends text to the provider you choose. Prefetching can send and bill text before you hear it. The plugin has no developer-operated relay or built-in telemetry. Local helpers run with your permissions. Audio, exports and history can contain private information. [Storage, consent and local permissions](docs/reference.md#privacy).

## Detailed reference

[Voice setup](docs/guide.md#voice-setup-and-reading) · [Academic reading](docs/reference.md#academic-reading) · [PDF and bookmarks](docs/reference.md#pdf-reading) · [Audio export](docs/reference.md#audio-export) · [Commands](docs/reference.md#commands) · [Development](docs/reference.md#development) · [MIT license](LICENSE)

## Feedback

Questions or problems? [Open a GitHub issue](https://github.com/laginae/note-reader-cosyvoice/issues). Please remove note content, API keys and private paths from screenshots and logs.
