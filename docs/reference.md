# Desktop reference: CozyCat Read Aloud (3.0.0)

[Home](../README.md) · [简体中文](reference.zh-CN.md) · [User guide](guide.md) · [Changelog](../CHANGELOG.md)

[Voice setup](guide.md#voice-setup-and-reading) · [Academic reading](#academic-reading) · [Privacy](#privacy) · [Timer and media keys](#timer-and-media-keys) · [Commands](#commands) · [Audio export](#audio-export) · [PDF](#pdf-reading) · [HTML](#html-reading) · [Web pages](#web-page-reading) · [Development](#development)

## Voices, outlines and reading views

### System voice details

**First install and reset.** Windows and macOS use **System speech** after installation or a reset of **Speech engine** or all settings. Linux shows **Setup needed** until you configure a supported engine. Updating the plugin keeps the engine, model and voice you saved. A default online preset does not grant permission to send text. Resetting the speech engine or all settings clears online speech consent but keeps saved credentials and your strict routing preference.

1. Select **System local speech (Windows/macOS)** in plugin settings. No API key, model download or extra TTS package is required when a compatible voice is already installed.
2. Choose **System default (already installed)** or an installed voice from the detected list. Use **Refresh** after installing voices and **Preview** to test a voice without sending note text to a provider. Windows and macOS voice preferences are stored separately.
3. Read and export using the usual controls. System speech produces normal-pace PCM WAV; the panel adjusts playback speed and volume without resynthesis. Exported WAV remains at normal pace. Pause, segment navigation, progress seeking and confirmed scoped export remain available.

**Continuous reading on Windows.** The plugin starts a local SAPI helper on demand. Consecutive segments can share that process, but each segment is synthesized separately. The helper retires after about 30 idle seconds or 128 requests. A later request can start a new helper. If startup or communication fails, the plugin can use a one-off local call, not a cloud service. This needs no device audio cache and does not unlock Narrator-only voices. macOS continues to use `say`.

**Optional Windows voice downloads:** Install ordinary system voices from **Settings -> Time & language -> Speech -> Manage voices -> Add voices**, then refresh the plugin list. Narrator-only downloads are separate: recent Windows 11 uses **Settings -> Accessibility -> Narrator** (or `Win+Ctrl+N`) -> **Narrator's voice -> Add voices -> Add**; older layouts may show **Add natural voices** or **Add legacy voices**. See [Microsoft's help](https://support.microsoft.com/en-us/accessibility/windows/narrator/appendix-a-supported-languages-and-voices). **The plugin cannot directly synthesize audio with Narrator Natural / Natural HD voices, even after download.** Microsoft does not currently provide a supported public interface for this plugin to use those Narrator voices; Windows system speech uses SAPI, not Narrator. Refreshing or downloading again cannot unlock them. Alternatively, use the independent **Reading text** view with Windows Narrator, as explained below. Do not modify the registry to force access. This limitation does not apply to macOS voices or Microsoft online speech services.

On macOS, open **System Settings -> Accessibility -> Read & Speak** (older versions: **Spoken Content**) and manage/download **System voice** options; names vary by version. Download a language or offered enhanced voice, then refresh the plugin list. See [Apple's official steps](https://support.apple.com/guide/mac-help/change-the-voice-your-mac-uses-to-speak-text-mchlp2290/mac). Siri-only voices may not appear in `say`.

**Privacy:** With installed offline voices, synthesis is local, similar to local CosyVoice: this mode does not send reading text to a TTS provider, install voice packs, or fall back to a cloud engine. Voice downloads require internet and are an explicit OS action. This is a simpler text-processing boundary than online TTS, not a guarantee about all OS telemetry, third-party installed voice engines, exported audio or vault synchronization. Temporary text/audio still follow the plugin's cleanup policy. No speech API quota is used. Voice quality and language coverage depend on installed voices; do not assume cloud-level neural quality. Windows native synthesis has been tested; macOS command handling has automated tests but still needs validation on a real Mac.

### Docked Outline and Reader

Use the ribbon's **Open outline and reader** icon or the command with the same name. The view opens on the left the first time; drag its tab to another dock if preferred. Obsidian retains the layout. Headings fill the available height, with search, expand/collapse, and one-to-four-line titles.

Click a heading to navigate without changing playback. Right-click to read only its section or continue from it, or enable **Double-click to read from section** in **Outline options**. Reading controls are collapsed initially; pause/resume and stop remain available during a session. Switching documents updates the outline without changing playback. Browsing uses a shaded row; a reliably located reading section uses accent text.

During reading, choose **Outline options → Sleep timer** even with the controls collapsed. Expand **Reading controls** for the same speed choices as the player, including **2.25×** and **2.75×**.

The docked view uses compact, left-aligned titles and indentation. **Heading depth** groups expand/collapse and two-/three-level expansion in one menu; **Refresh outline** is under **Outline options**. H1/H2 labels are hidden by default and can be enabled there, appearing at the right edge without changing title indentation. The view shares the existing Markdown, PDF and local HTML Reader outline/parsing and playback paths, retains up to 20 documents' folds/search/scroll in memory, and does not parse documents while hidden. Mini outline and Floating TOC preferences are unchanged.

### Reading Toolbar and Focus Reading

Settings let the original reading ribbon icon open the sidebar, toolbar or both in Markdown, PDF, HTML Reader and Web viewer panes. Choose a highlight color and 5–60% strength, or reset highlighting independently. The original reading sidebar includes a searchable heading tree for Markdown, PDF and local HTML. Expand/collapse all, or enable Outline focus view to give the directory the remaining sidebar space while retaining playback controls. Click a heading to navigate without changing playback; its play button reads from that section, and its menu can read only that section. Expansion, search and scroll state are kept in memory for up to 20 documents. Manual browsing suspends following; toggle Follow reading to resume it. Current-section markers appear only when a reliable position is available. Export and diagnostic details are under More actions.

Markdown highlights follow the currently playing audio part while the logical segment number stays unchanged. Exact source text can receive a narrower mark in the editor; Reading view marks the corresponding paragraph or verified list item. Both use a single pale background, with an optional side marker under Playback and interface. Formula transformations and uncertain list layouts fall back conservatively. Editing the note clears stale highlights and shows one notice per reading session; restart reading to use the edited text. No additional speech requests are made.

Use **Reading toolbar** in the control panel, the pane header's audio icon, or **Toggle reading toolbar in current note, PDF, HTML or web page**. The toolbar stays above the original content, preserving images, embeds and layout. It provides pause/resume, segment navigation, five-second seeking, progress, speed, volume and three reading scopes. Close it without stopping playback. Outline controls are available for Markdown, PDF and local HTML Reader, not external Web viewer pages.

The toolbar's outline icon opens the **mini outline**, also available from the document-edge button or **Toggle mini outline** command without starting playback. Search headings, choose expanded levels, or pin the directory. Titles use two lines by default, configurable from one to four, with no trailing menu buttons. Right-click a heading (or press Shift+F10) to reveal its full title, read from it or read only that section including subsections. The same actions are available in the top **Outline options**, with a label identifying the target section, including on touch screens. Clicking a title navigates without starting speech. Common Markdown formatting is cleaned only in directory labels. A shaded row marks the browsing location; accent text and a small play marker identify the reliably located reading section. Browsing the directory pauses its following; the **Return to reading** arrow brings you back. During playback the main button only pauses or resumes. Use More controls to start a different scope; narrow panes also put five-second seeking there. Export still requires confirmation. Changed documents invalidate old navigation targets.

**Layout and controls:** adjust the width from 180 to 600 pixels, with automatic limits in narrow panes. Reading shortcuts appear above Mini outline in settings; secondary preferences are under **More outline options**. Desktop header icons and scrollbar thumbs appear on hover or keyboard focus, with a pin indicator while idle; touch controls and native scrolling feedback remain available. Top/bottom arrows navigate without starting speech: both stay in the header if the controls fit, or move together into Outline options. Section captions and actions share one compact row; narrow/touch layouts use a section-action menu. Optional mouse double-click reading is off by default. With mouse input, unpin and move outside to collapse; touch unpinning collapses immediately. Close and Escape remain available.

**Floating TOC coexistence:** in **Playback and interface → Mini outline**, the **Mini outline button** setting offers **Auto**, **Always show** or **Hide button**. Auto hides our document-edge entry when a recognized floating-outline plugin is enabled, including Floating TOC; toolbar/command access remains. Cozy never modifies or disables another plugin. Choose left/right placement and an optional desktop transparent background. The compact icon bar reveals search and expanded-level options only when needed; phones and tablets keep a solid background and larger controls. Icon hover opening is optional and off by default; touch uses tap. This can replace a basic floating chapter navigator, not every advanced TOC feature. Mini-outline search, folding and pin state stay in memory for up to 40 documents. It does not scan the vault; opening a PDF outline can still take time. [Behavior and limits](mini-outline.md).

**Collapsed outline:** **More outline options > Collapsed appearance** offers Auto / Chapter lines / Outline icon. Auto uses subtle chapter lines for a mouse and a 44-pixel icon target for touch. Hover the lines briefly to reopen; click a title to navigate, or pin to keep the outline visible. Dense outlines are summarized, not shown as page percentages. The icon is retained until headings are loaded, so this does not trigger extra PDF parsing. Explicit hiding and Floating TOC coexistence still take priority.

**Automatic opening:** enable **Open mini outline on startup** to open and pin the current outline after workspace restoration, hiding its edge entry while expanded and without starting speech. It is off by default, so ordinary startup does not read document text or parse PDFs. When enabled, only the active document is loaded; background tabs are not parsed. Dismissing the outline prevents further automatic opening in that session; the entry then follows the **Mini outline button** preference.

A pinned, open outline stays visible when you switch documents and updates to the active document's headings. Closing or unpinning it stops automatic following; playback and keyboard focus remain unchanged.

The optional **Focus reading** view remains useful for extracted text and system Narrator. Its selection commands use the actual selected occurrence, including repeated phrases. Reading from a selected position in a progressively loaded PDF body requires the complete body first.

**PDF highlighting:** a faint, connected line background follows the current audio part while the logical segment number stays unchanged. Reliable sentence timing can narrow the range further; this is not word-by-word synchronization. The full segment is uniquely anchored in locally parsed PDF text before mapping its active range to visible text layers. For cross-page segments, verified marks can appear on an already loaded page while the next page is still loading, and Locate follows the active part's page. Layout caching reduces repeated geometry work; text cleaning uses the reading session's settings. Uncertain layouts, transformed formulas and unavailable text layers receive no guessed marks. Scanned pages require OCR. Highlighting does not upload the PDF or make extra speech requests. PDF auto-follow is a separate option, off by default.

**Auto-follow controls:** use the up/down arrow button beside Locate in the document toolbar or sidebar. Both reflect the same document-type preference. Manual scrolling suspends follow only for the current reading session. Click Auto-follow again, or use Locate to return to the matched text and resume following if it was suspended. Locate does not enable a disabled preference. A new reading session uses the saved preference. Ordinary clicks do not pause following. PDF requires highlighting and reliable matching, scrolls only when needed, and does not change zoom. A trusted page can be brought into view before its text layer finishes loading; uncertain matches do not move the viewport. Settings > Playback and interface includes **Follow PDF reading**.

**Locate current reading:** use the locate icon beside the toolbar speed control or in the sidebar progress heading to return to the current source passage without restarting playback. Markdown, PDF, HTML Reader and already-open Web viewer pages are supported. When only a PDF page or full segment can be located, a notice explains the fallback; changed or uncertain sources are not guessed.

When you return to a Markdown note, the reader checks the text, not just the autosave timestamp. Locating checks the current editor text against the reading snapshot, and the mini outline keeps its reading marker when the text still matches. If playback advances while the note opens, locating uses the latest passage. Genuine edits and PDF/HTML revision checks remain protected.

**HTML/web highlighting:** an independent setting marks matched current paragraphs in HTML Reader and Web viewer (including Reader mode) with a single pale background, without rewriting the page or replacing selection. Formula-aware matching uses verified original prose; it does not imply exact word or sentence timing. Repeated text, changed content, unsupported browser versions and inaccessible frames remain unmarked. Optional following is off by default; when enabled, an off-screen new segment scrolls into view. This adds no speech API requests.

**PDF outline and bookmarks:** prefer existing bookmarks; otherwise detect numbered headings and typography locally. Review titles, numbering and levels, navigate, read one section or continue from it. The draggable title bar and Center button reposition the dialog; Select all / Deselect all control bookmark inclusion. Reopening an unchanged PDF reuses its outline and edits from a bounded memory-only cache (up to three PDFs, subject to a size cap). Reloading the plugin, clearing temporary data, file changes or cache eviction require reanalysis. No outline text is stored in settings.

**HTML outlines:** use semantic HTML headings first, with conservative detection of short, standalone consecutive section numbers such as `1`, `1.1` and `1.1.1`. Inferred entries are labeled; isolated numbers, missing parents, ordinary lists and dates are excluded where detectable. Navigate or explicitly read a section with its subsections, or continue from it. Review inferred headings: numbering alone cannot prove that a paragraph is a heading.

Saving bookmarks requires confirmation. Save a copy by default, or enable overwrite with a verified original backup. Existing bookmarks can be kept, merged or replaced. Encrypted or signed PDFs are refused. This writes PDF bookmarks, not a visible table-of-contents page, and does not change the document layout.

### PDF Footnotes

PDF reading skips recurring headers, footers, page numbers and confidently identified glossary tables by default. Settings can retain headers/footers or include the glossary in body reading. The PDF toolbar scope menu offers **Glossary only (whole PDF)** and **Footnotes only (whole PDF)** without changing global settings, and reports when no matching content is identified. Detection is local and does not modify the PDF. Selection-only reading is not filtered.

**PDF footnotes:** **PDF footnote reading** defaults to **Body only**. Choose **Footnotes after body**, **Original order, including footnotes**, or **Footnotes only** in settings. Detection conservatively combines bottom-page numbering, font size, spacing and extractable separator lines; uncertain text is retained. Full PDF reading and exports use this setting; selection-only reading and exports preserve the selected text. Detection varies with layout; original order provides a comparison mode.

### Read Saved Copilot Conversations

**Setup:** Install and enable the **Copilot** community plugin in Obsidian to create and save conversations. Copilot is a separate plugin and is not bundled with this reader. It is optional: ordinary note, PDF, HTML and web-page reading does not require it. This feature reads saved Markdown transcripts, so Copilot does not need to remain open while an existing saved conversation is read.

Enable **Autosave Chat as Markdown** in Copilot, then use the toolbar's **Read Copilot chat** icon, the sidebar's **More actions**, or the **Read saved Copilot chat** command. Choose a conversation, preview its text, and select the latest reply, last two replies, or latest question and answer. Reading only AI replies is the default; including your questions is optional.

For one-click playback, choose **Read latest reply** in the chat picker or **right-click the toolbar chat icon**. This reads only the latest saved AI answer in the most recently modified saved conversation, not necessarily the chat currently on screen. It never falls back to another conversation when no readable answer exists. Your current speech engine and online-processing consent still apply. Left-click continues to open the picker and preview.

The plugin finds vault folders named `copilot-conversations`; a custom vault-relative folder can be set in the reader settings. An explicitly open conversation note can be preselected. Otherwise you choose the conversation, so a recently modified file is never silently treated as the current chat. The picker reads only the selected file, up to 2 MB, and requires a refreshed preview if it changes.

This integration uses Copilot's saved `user` / `ai` Markdown messages and timestamp footers, checked against Copilot 4.0.13. It excludes saved context metadata, system/tool messages and recognized reasoning/tool envelopes. Unsaved replies are unavailable, and a pending question is not paired with an earlier answer. Pause, speed, volume and navigation use the normal player. Conversation playback does not add a reading-history anchor or inject buttons/highlights into Copilot's chat window.

Browsing and previewing are local and make no speech API calls. Playback uses the selected engine and its existing online-processing consent: online engines receive the selected text. The dialog identifies that destination before playback. The feature can be disabled in settings.

### Focus Reading, Highlighting and Windows Narrator

Click **Focus reading** in the control panel, or run **Toggle focus reading / Narrator document**. Click again, or use the view's back button, to close it and return to the original attached note without stopping playback. The view loads text locally without TTS requests or API secrets. Markdown uses Obsidian's native renderer and theme fonts, retaining headings, lists, emphasis, formulas and tables, with selectable text. Images and embeds are not automatically loaded; executable code-block processors and raw HTML are disabled in this view. Other formats display extracted text, not their original page layout. Playback reuses the existing queue, including progressively parsed PDF chunks; the view never saves a second document to settings.

- **Highlight:** off, current segment, or sentence when reliable timestamps exist. Original Markdown editor/live-preview and reading panes also receive temporary source-block marks without changing text or selection. Windows ordinary system voices collect word boundaries during the same synthesis; exact source matches allow sentence marks in the editor. Native Markdown reading mode uses block marking; other engine adapters use segments. Edits or uncertain source mapping disable original-note marks rather than guessing. PDF marks follow the conservative matching rules above. No extra per-sentence API requests are made.
- **Follow:** off by default. Only scrolls when a new highlight leaves the viewport; manual scrolling suspends following and keyboard focus stays unchanged. Text and selected ranges are not rebuilt on progress updates.
- **Narrator:** stop plugin playback, then choose the accessibility icon in the reading view and confirm startup. Select a starting paragraph and use Narrator key (`Caps Lock` or `Insert`) + `R`; `Ctrl` stops speech and Narrator key + `Esc` exits. Windows Narrator uses the voice selected in its own settings, including installed natural voices. This is an accessibility route, not direct synthesis through the plugin: the plugin's pause, seek, audio export and sentence timeline do not control Narrator. The plugin does not change the registry, install voice packs or terminate an already-running Narrator.

Windows WAV uses 16 kHz mono 16-bit PCM to avoid the observed boundary-time mismatch caused by resampling ordinary SAPI voices; macOS remains at 24 kHz. Invalid or incomplete boundary metadata falls back to segment highlighting. Windows English and Chinese public-text samples passed live boundary checks; macOS sentence synchronization is not implemented.

### Xiaomi MiMo TTS Quickstart

MiMo defaults to a configurable 200-character chunk cap (a conservative client setting, not an official API limit). Shorter configured limits are preserved. This can increase request count. Non-normal completion reasons and malformed/truncated WAV files stop reading without advancing or automatically resynthesizing. A normal completion signal is not proof of word-for-word fidelity; MiMo currently returns no audio transcript for verification.

1. Create a regular API key in the [MiMo console](https://platform.xiaomimimo.com/), not a Token Plan key.
2. Select **Xiaomi MiMo TTS** in the plugin settings. Store the key with Obsidian SecretStorage, or use a one-line key file outside the vault on older Obsidian versions.
3. Read the privacy notice and enable **Allow MiMo online processing**. Select one of eight official voices; the default is **Bing Tang / 冰糖 (Chinese female)**. Xiaomi does not specify US/UK accents for these presets.
4. Read or export a note/PDF using the existing controls. The model is `mimo-v2.5-tts`, producing WAV audio. Online chunking and the selected playback buffering mode also apply. Synthesis speed is requested through a natural-language instruction, not a guaranteed numerical rate.

Check [MiMo pricing](https://mimo.mi.com/docs/zh-CN/price/pay-as-you-go) for current prices and quotas. The [MiMo privacy policy](https://privacy.mi.com/XiaomiMiMoPlatform/zh_CN/) states that supplied text is not used for training without prior consent, but **zero data retention is not confirmed**. Plugin consent only permits synthesis, not training. MiMo is a separate direct API engine, not an OpenRouter ZDR route. Voice cloning and voice design are not included.

## Features

- Reads the current Markdown note, text-based PDF or local HTML file, selected text in the corresponding view, or from the selection to the end of the active file. HTML selections integrate with HTML Reader.
- Extracts PDF text locally with Obsidian's built-in PDF.js, uses coordinates to improve common two-column reading order, and progressively feeds speech chunks while later pages continue parsing.
- Uses paragraph-, line-, sentence-, and clause-aware chunk boundaries while keeping configured character limits as hard upper bounds.
- Remembers local Markdown, PDF and HTML positions for the current session by default. Persistent history is opt-in, with a separate clear-history control.
- Exports all, selected, or remaining content from Markdown notes, text-based PDFs and local HTML files as one audio file: WAV for OpenAI Realtime, local CosyVoice and MiMo, MP3 for Edge, Azure and OpenRouter. Save it in Obsidian's attachment folder, beside the source file, or in a custom vault folder; Markdown notes also support exporting and inserting the completed attachment.
- Opens a right-side `Voice Reader` control panel.
- Shows synthesis/playback phase, whole-reading progress, percentage, and text preview.
- Supports pause, resume, stop, Space to pause or resume in the control panel, repeated Left/Right Arrow 5-second seeking, previous/next chunk buttons, and progress dragging while the current audio chunk is playing.
- Playback speed ranges from **0.5× to 3×**. Quick choices include 1×, 1.25×, 1.5×, 1.75× and 2×. Use the speed menu for the other rates.
- Choose a compatible system voice, local CosyVoice or an online provider under [Speech engine](guide.md#voice-setup-and-reading). Updates keep your existing choice.
- The settings header offers English, Chinese, German, French, Russian, Korean, Japanese, Spanish, Italian and Portuguese. Common command names follow the interface language without changing the voice or formula language. Some advanced help and secondary dialogs remain in English. Search can open another category and reveal a collapsed setting without running its action.
- Requires a separate opt-in before each online engine can receive text.
- Uses separate local and online chunk limits. Online notes, PDFs and HTML default to `200,400,800`, with at most one future audio part synthesized early by default. MiMo's additional chunk cap still applies.
- **Smart quick start** applies to any unprepared playback target, including later segments and chapter jumps: complete sentences reaching 20 non-whitespace characters, then 40 more, then the remaining text. Parts share one segment number and timeline. In-flight or already prepared requests are reused without splitting or resynthesis. Normal background prefetch keeps its existing plan; at most one upcoming audio part is prefetched by default. Each split segment can add up to two requests; actual latency and billing depend on the provider. The option applies to new reading sessions, and audio export uses normal chunking.
- Optional **Rapid quick start** lets a complete opening sentence of 5–19 non-whitespace characters play sooner, followed by the usual 40-character stage and remainder. Other openings use the standard rule. It replaces the first threshold, not an extra tier: at most three audio parts, with no increase to the prefetch limit. Prepared requests and exports are unchanged. Choose Off, Standard (default), or Rapid under Playback and interface; changes apply to new reading sessions. Shorter opening audio may increase the chance of a pause before the next part; actual latency depends on the provider.

The three-part limit above describes quick start itself. Optional **Continuous listening** can further split the remainder into sentence groups and uses its own bounded future-audio horizon; it does not re-split requests already sent.
- Uses Obsidian SecretStorage for Azure and OpenRouter API keys by default on Obsidian 1.11.4 or later, with an external key-file compatibility option.
- Provides common Chinese and English voice presets, model-specific OpenRouter voice menus, and custom voice ID fields.
- Cleans Markdown before synthesis; small tables become column and row descriptions, while long numeric tables can be omitted.
- Merges adjacent citations: `[2][4]` and `[2], [4]` become "references 2 and 4" in English prose, or "文献2和4" in Chinese prose. Preserves unit labels such as `[s]` and `[%]`.
- Each settings category has a confirmed **Restore this page defaults** action; **Restore all default settings** remains in Privacy and help. Credentials and their references, service configuration, interface language and reading records are preserved. No audio or document files are deleted. Synthesis settings apply to the next reading session; the active session keeps its configuration. Restoring history mode to session-only removes its disk copy, retaining the in-memory records until exit.
- Provides a settings-page link to [GitHub Issues](https://github.com/laginae/note-reader-cosyvoice/issues) for feedback and bug reports.

## Academic reading

**Reading content:** New installs use Everyday: brief simple formulas and headers once for simple tables; multiple numeric values keep their column labels. Academic detail uses explicit structure and row headers. Upgrades retain Custom. Switching presets does not enable online speech or OCR.

**Markdown and extracted text.** With **Strip Markdown** enabled, the reader skips Markdown comments such as `%%aside%%`. It treats text already extracted from PDF, HTML or OCR as plain text. A literal `%%` or `<!--` there does not hide the rest of the passage. Formula and citation rules can still apply.

**Markdown footnotes.** In `Result[^1]`, only “Result” is spoken. In `[^1]: Source details`, the explanation remains at its original position. Inline notes such as `^[More detail]` keep their text too. These rules do not strip exponents such as `$x^{2}$` or ordinary citations such as `[6]`. See [PDF footnotes](#pdf-footnotes) for page layout rules.

**Mixed Chinese and English.** Short formulas take their language first from the sentence they appear in, then from nearby prose. A token such as `SOC` or `alpha` alone does not determine the language. For example, `$x > 0$` can read as “x 大于 0” in Chinese and “x greater than 0” in English. When context is unclear, the reader uses **Math reading language**. **Skip math** still takes precedence, and the voice stays the same.

In concise style, simple subscripts read naturally: `$z_{\mathrm d}$` as "z d", `r_{t+1}` as "r t plus 1", and `x_{i,j}` as "x i j". Letters stay separated; verbose style retains "subscript", and compound subscripts retain structural cues. Font and spacing commands do not make a short formula complex; explicit skip settings and complex-formula safeguards still apply.

Standalone operators such as `\max` and `\min` are read as "max" and "min"; `\lim`, `\sum` and other common symbols receive their usual labels. Short single-argument functions such as `\sin x` and `\ln(x)` are also supported. Nested or unsupported expressions still follow the existing omission rules, and **Skip all formulas** remains authoritative. Start a new reading session to replace previously prepared audio.

Concise style also reads short fractions naturally: `(x-y)/\bar z` becomes "the difference of x and y, divided by z bar", and `x/(y+z)` becomes "x divided by the sum of y and z". Equivalent `\frac` forms use the same grouping. Verbose style retains structural cues; nested or ambiguous expressions keep their existing safeguards. This changes spoken text only, not the document or highlight coordinates. [Local processing measurements](math-speech-performance.md).

Short variable labels also read naturally in concise style: `\widehat q` / `\hat q` as "q hat", `\widetilde{x}` as "x tilde", `\ddot{x}` as "x double dot", `x'` / `x^{\prime}` as "x prime", `q^{\ast}` as "q star", `A^{\top}` as "A transpose", and `\vec{x}` as "vector x". Indices keep their order, for example `\widehat{q}_t` as "q hat t" and `\bar{x}_{i,j}` as "x bar i j". Chinese formula speech uses Chinese labels for vectors and transpose. These labels do not assume an estimate, derivative or optimum; ordinary `A^T` stays a power. Verbose style and smart-mode complexity limits are unchanged. PDF prime glyphs and positioned superscripts require reliable text/font evidence; this does not reconstruct arbitrary accent layouts. Changes apply to the next reading session, not cached audio already prepared.

Conventional bounds such as `[\ell,u]` and matching `E_{\min}` / `E_{\max}` endpoints use concise "to" phrasing; verbose mode retains "closed interval". Simply subscripted adjacent factors are separated by "times".

Concise style recognizes short intervals when nearby prose explicitly identifies them or the formula uses membership such as `x\in[a,b]`. Open/closed endpoints stay distinct; unary signs use "minus"/"plus". In concise style, otherwise ambiguous short `(a,b)` or `[a,b]` pairs use neutral pauses ("a, b"), not an assumed interval; verbose style keeps brackets. Existing standalone numeric closed intervals and conventional bounds remain supported, but explicit coordinate/vector context prevents range wording. Simple two-argument calls state their arguments. Whole expressions such as `(a+b)c` use "the sum of a and b, times c"; isolated or unsupported arithmetic groups keep structural cues rather than silently losing precedence. Short sets support up to three simple members, or two to six numeric alternatives in an explicit membership statement. A label such as `v^{(j)}` is read as “v superscript j”; ordinary squares remain squares. PDF braces and superscripts depend on font or position evidence. Complex smart-mode omissions and explicit skip settings remain in force. Original text and highlight coordinates are unchanged; start a new reading session for the new pronunciation.

Signed exponents such as `10^{-9}` explicitly use "negative 9"; short formulas support escaped numeric percentages. Short endpoint names such as `lo/mid/hi`, decorated variables such as `\overline b`, and local real-domain/search wording can identify intervals. Bar names the accent, not necessarily a mean. **Reading content > Custom > Interval speech (concise style)** optionally says only the lower bound "to" the upper bound, omitting bracket and endpoint-inclusion labels. Endpoint conditions remain the default and explicit formula style retains supported structural detail. The shorter option loses open/closed detail; it does not reinterpret coordinates or remove grouping from complex expressions.

Concise style reads tuples containing two or three simple unary calls, such as `(f(x),g(x))`, with neutral pauses: "f of x, g of x" rather than bracket names or interval wording. Compact two-capital labels such as `AB(x)` retain their letter order and use "of" without inferring multiplication. Compound arguments and unsupported nested grouping retain structural cues or follow smart omission rules. Explicit style keeps brackets; source text and highlight coordinates are unchanged.

Short decorated functions such as `\underline f(x)`, `\overline g(x)` and `\hat f(x)` read as "f underbar of x", "g bar of x" and "f hat of x". Short prime/star heads and scripted, accented or numeric arguments use the same bounded rules, for example `f(x_i)` as "f of x i". Accent and index labels are preserved without assuming a bound, mean, derivative or optimum. Verbose style retains structural brackets; compound arguments and complex smart-mode omissions remain protected. Restart reading to replace already prepared audio.

**Reading content → Custom → Simple function speech** can force or omit “of”. Everyday follows the formula language: Chinese “f x”, English “f of x”. Natural comparisons retain endpoint inclusion. Complex-formula safeguards remain in effect.

Settings are organized into five pages: **Speech engine**, **Playback and interface**, **Academic reading**, **Export and storage**, and **Privacy and help**. A compact language selector sits beside the title and wraps on narrow windows. The header and category tabs scroll normally with the page, avoiding overlapping text. Page changes do not alter preferences; changing a setting that redraws the page preserves the selected category. Online consent and credentials stay next to the selected engine, while resetting all settings remains at the bottom of Privacy and help.

The separate **Academic reading** settings section groups formulas, tables and PDF ancillary content. Processing is local and changes only the text prepared for speech, not your document. Enable **Strip Markdown** for Markdown/PDF text cleanup.

| Setting | Default | Alternatives |
| --- | --- | --- |
| Formula reading | Smart: skip complex formulas | Read supported formulas; skip all recognized formulas |
| Formula style | Concise: `x_i` → `x i`; `\bar{x}` → `x bar` | Explicit: `subscript` / `下标` |
| Table reading | Smart: skip long numeric tables | Read all; skip recognized tables |
| Announce skipped content | Brief omission notice | Disable for continuous prose |

Short fractions, roots, absolute values and common operators are converted conservatively. For example, `\frac{1}{2}` becomes "1 over 2" or "2 分之 1". `bar` names an overbar; it does not assume the symbol means an average. Unknown commands, matrices and complex integral or summation expressions are omitted rather than guessed. Smart mode measures formula complexity after shortening command names, not the old raw 12-character limit. "Read supported formulas" increases the length allowance but does not support arbitrary LaTeX.

For Markdown and HTML, smart table filtering requires at least 8 data rows or 48 nonempty cells, at least 16 nonempty cells in total, and at least 60% numeric cells. Captions outside Markdown tables and HTML captions are retained. Text-heavy glossaries and small tables remain readable. Explicit HTML selections retain table data.

**PDF layout:** The reader separates keywords from adjacent abstracts and skips labels inside vector figures when drawing records match the text layer. It keeps captions and reads tables by row when column boundaries are clear. Smart mode groups complex numbered displays and skips long numeric tables. Ambiguous layouts can still read out of order; scanned pages require OCR.

Interface language, voice and formula language are independent. Formula conversion currently supports English and Chinese. The eight additional READMEs are concise translated guides; the full configuration reference remains in English and Chinese.

## Privacy

**Applies to all speech engines:** the plugin provides no developer-operated relay for reading text or API keys and has no built-in usage telemetry. Online text goes to the selected speech service or configured endpoint; local wrappers and third-party programs control their own network behavior. Temporary text/audio, configuration, exports, optional reading history and diagnostic logs may exist locally. Temporary files follow your cleanup settings. Provider retention/training policies are separate, and revoking authorization cannot recall data already sent. The same general notice appears at the top of **Privacy and help** in settings.

**BYOK:** text and any selected credential go to the configured endpoint. All remote profiles require HTTPS. The [local server](guide.md#local-speech-server) profile uses HTTP only on this computer. The server may forward text to upstream services. Review the provider, intermediary and account policies yourself. This plugin cannot verify or enforce no-training or zero data retention for BYOK. Consent is configuration-specific and off by default; HTTP redirects are not followed. API keys are read from SecretStorage or a file outside the vault, not stored in profile data. Export still requires its separate confirmation; failed BYOK synthesis requests are not automatically retried.

Existing engine choices are preserved. In `Local CosyVoice` mode, the plugin itself does not send note or extracted PDF text to Microsoft, OpenAI, or another remote TTS service. The configured wrapper remains part of your trust boundary and may make its own network requests.

PDF extraction uses Obsidian's bundled PDF.js and `Vault.readBinary`; the PDF file itself is not uploaded by this feature. To support PDF selection commands, the plugin temporarily keeps the selection's page number, relative in-page coordinates, and up to 2,000 characters of locator text in memory only; none of this selection locator is saved to settings or diagnostic logs. When an online speech engine is selected and its consent is enabled, extracted PDF text chunks are transmitted under the same rules as note text. Scanned or image-only PDFs need OCR before the plugin can read them.

HTML body extraction uses a bundled inert HTML parser. It decodes entities and removes scripts, styles, embedded frames, forms, navigation, footers, and explicitly hidden elements, without executing HTML or fetching resources. HTML Reader controls how the page itself is displayed; its own security settings and resource loading are separate from this reader's extraction. Selected HTML text, the extracted body, and range offsets are held transiently in memory and are not written to settings or diagnostic logs. Online engines receive readable text in the chosen scope only after consent; the HTML source file and resource URLs are not uploaded by this feature. Optional resume history can save a short HTML text anchor under the same 180-character limit as notes.

`Remember reading position` offers **Off**, **This session only** (default), and **Keep across restarts**. Session-only records stay in memory and are discarded when the plugin reloads or Obsidian exits. Existing users who enabled persistent history retain that choice. Only persistent mode writes local file paths, timestamps, PDF pages or chunk indexes, part indexes, playback times, and text anchors capped at 180 characters to `data.json`; this is sensitive metadata, not an audio cache or a complete document. Switching away from persistent mode removes its disk copy while retaining in-memory records until exit or explicit clearing. Use `Clear saved reading positions` to clear the records without deleting exports or credentials.

Switching tabs saves the current position without stopping playback. Starting another document saves and stops the previous session, with temporary audio removed under the cleanup setting. Reopening a file does not autoplay: use **Resume file** to continue, or **Read file** to start over. Explicit selection commands take precedence over history. The same active audio resumes exactly. After stopping, an exact resume is also possible with **Reuse audio on this device** enabled, a reliable text match, and the original audio part still in the cache. Otherwise playback restarts from the saved segment's beginning. Resume after restarting Obsidian requires persistent reading history; it stores a bounded audio identifier and text digest alongside the existing anchor, not a copy of the segment or any credentials.

Edge, Azure, and OpenRouter are opt-in online modes. Edge passes each chunk to the configured `edge-tts` executable. Azure sends each chunk by HTTPS to the selected Azure Speech cloud and region. OpenRouter sends each chunk to OpenRouter and an eligible upstream TTS provider. The plugin will not start an online mode until its separate online-processing consent setting is enabled. OpenRouter consent permits that transmission only; it does not permit non-ZDR routing. By default, the plugin may prepare one upcoming audio part during current synthesis or playback. Stopping or jumping can leave already-sent requests unused and still billable. Select **On demand** under **Online playback buffering** to avoid sending the next part early. Provider billing units vary, so this bounds avoidable work rather than guaranteeing a fixed cost reduction.

Each audio export requires confirmation. For an entire PDF or a PDF export from selection, local extraction and selection matching finish before confirmation. The first dialog shows the scope, engine, segment count, character count and planned destination. On resume it identifies reused segments and the remaining synthesis work. Online processing may incur charges. Some providers allow bounded retries for temporary failures, so network attempts can exceed the planned segment count. Stop cannot recall requests or an attachment write that has already started.

**What can reach disk?** Azure, OpenRouter, MiMo and custom APIs (BYOK, including loopback and Realtime) take synthesis text directly from memory, without writing a temporary text file for each part. System speech, local CosyVoice and the Edge helper can still use temporary input files. Online requests still send text to the selected service. Avoiding a local text file is not offline processing.

Temporary files use a vault-specific folder under the system temporary directory. The plugin attempts to remove helper input files after synthesis. **Clean temporary audio** governs the remaining session files and startup cleanup. Export needs temporary audio, with different retention rules for interrupted synthesis and a failed merge. See [Audio export](#audio-export). The audio contains spoken content, and a crash can leave files behind. Diagnostic logging is off by default and records limited failure information when enabled.

| Goal | Action | Effect |
| --- | --- | --- |
| Delete reusable copies | **Export and storage → Clear reusable device audio** | Invalidates earlier cache reads and writes without interrupting current playback or deleting exports. New audio can be cached if reuse remains enabled. |
| Disable reuse across readings | Turn off **Reuse audio on this device** | Disables reuse and attempts to clear the separate cache. Retry clearing if it fails. Does not revoke online access. |
| Revoke online permission | Disable consent for the active service or profile under **Speech engine** | Stops the affected reading or synthesis. A cache hit cannot bypass consent. Sent data cannot be recalled; clear saved audio separately. |
| Discard a pending export or merge | **Export and storage → Clear temporary data** | Stops reading and clears temporary segments and the PDF outline cache. This is different from clearing reusable device audio. |

Azure and OpenRouter keys use Obsidian SecretStorage by default on Obsidian 1.11.4 or later. The plugin's `data.json` contains only the selected secret identifier, not the secret value. Obsidian documents SecretStorage as vault-specific local secret storage; it should not be described as a guaranteed operating-system credential manager or macOS Keychain integration. A one-line key file outside every vault remains available as a compatibility fallback, and existing key-file configurations retain that mode when upgraded. See the official [Obsidian SecretStorage guide](https://docs.obsidian.md/plugins/guides/secret-storage).

Microsoft states that its real-time text-to-speech API does not retain the submitted text or generated audio; the text is still transmitted to and processed by the selected Azure Speech service. Confirm the terms applicable to your cloud and subscription. See [Azure Speech text-to-speech data privacy and security](https://learn.microsoft.com/en-us/azure/ai-foundry/responsible-ai/speech-service/text-to-speech/data-privacy-security).

Every OpenRouter synthesis request forces `provider.zdr: true` and `provider.data_collection: "deny"`; when no endpoint satisfies those restrictions, synthesis fails rather than weakening the policy. OpenRouter states that prompt storage is opt-in by default, but account-level input/output logging or data-sharing settings can still change that behavior, and request metadata is retained. Keep those account settings disabled for private content. See [OpenRouter data collection](https://openrouter.ai/docs/guides/privacy/data-collection) and [Zero Data Retention](https://openrouter.ai/docs/guides/features/zdr).

## Disclosures

- Network use: local mode launches your wrapper; Edge mode uses `edge-tts`; Azure uses an official regional endpoint derived from the selected cloud and validated region; OpenRouter uses the fixed `https://openrouter.ai/api/v1/audio/speech` endpoint.
- Local programs: Windows system speech uses Windows PowerShell, and macOS uses `say`. Local CosyVoice requires a trusted local `.ps1` file specified by absolute path and respects Windows execution policy. Edge TTS uses `edge-tts` from an absolute PATH entry or a full path to `edge-tts` (`edge-tts.exe` on Windows). OCR uses the optional local helper. The plugin passes arguments separately and limits inherited environment variables. These programs run with your permissions; use only trusted files.
- Direct storage access: temporary files are written under the operating system temporary directory. The plugin checks the local wrapper path and reads Azure/OpenRouter credentials from Obsidian SecretStorage or a configured key file outside the vault.
- Telemetry: the plugin does not include client-side or server-side telemetry.
- Updates: the plugin does not include a self-update mechanism.

## Requirements

- Obsidian desktop.

## Shared architecture

Platform-neutral text cleanup, semantic chunking, PDF coordinate ordering, reading-position anchors, and playback state live in [`note-reader-core`](https://github.com/laginae/note-reader-core). This desktop repository retains filesystem access, child processes, local CosyVoice, `edge-tts`, audio merging, and export handling. The separate [`note-reader-mobile`](https://github.com/laginae/note-reader-mobile) plugin uses the same core without bundling desktop-only APIs or local executable calls.

## Local CosyVoice requirements

- For `Local CosyVoice`: a working local CosyVoice setup and a PowerShell wrapper compatible with:

```powershell
cosyvoice-wrapper.ps1 -InputPath <txt> -OutputPath <wav> -Speed <speed>
```

A recommended script path is:

```text
%LOCALAPPDATA%\note-reader-cosyvoice\cosyvoice-wrapper.ps1
```

For local CosyVoice installation, hardware guidance, OS-specific notes, and wrapper examples, see [Local CosyVoice setup](local-cosyvoice-setup.md).

For `Microsoft Edge online voice`: install the `edge-tts` CLI and either make the command available on PATH or enter its absolute executable path in `Edge TTS executable`. The plugin calls it with `--file`, `--write-media`, `--voice`, and `--rate`.

### Install And Configure Microsoft Edge Online Voice

[`edge-tts`](https://github.com/rany2/edge-tts) is a third-party Python package published on [PyPI](https://pypi.org/project/edge-tts/) that calls Microsoft Edge's online text-to-speech service. It is not bundled with this plugin and is not a local voice model.

Recommended command-line-only install:

```powershell
pipx install edge-tts
```

If `pipx` is not installed yet:

```powershell
py -m pip install --user pipx
py -m pipx ensurepath
```

Then open a new PowerShell window and run `pipx install edge-tts`.

Alternative install if you manage Python packages directly:

```powershell
py -m pip install --user edge-tts
```

After installation, open a new PowerShell window and verify that the command is available:

```powershell
edge-tts --help
```

To list available voices:

```powershell
edge-tts --list-voices
```

Then open `Settings -> CozyCat Read Aloud`:

1. Set `Speech engine` to `Microsoft Edge online voice`.
2. Enable `Allow Edge online processing`.
3. Set `Edge TTS executable` to either `edge-tts` or an absolute path to the executable.
4. Choose a common voice preset or enter a custom voice ID.
5. Adjust `Speed` if needed. The plugin converts this to the `edge-tts --rate` option.

Common presets include `zh-CN-XiaoxiaoNeural`, `zh-CN-YunxiNeural`, `zh-CN-YunyangNeural`, `en-US-JennyNeural`, `en-US-GuyNeural`, and `en-GB-SoniaNeural`. Use `edge-tts --list-voices` for the complete list supported by your installed version.

If Obsidian cannot find `edge-tts`, use the absolute executable path in the plugin settings and fully restart Obsidian. Do not rely on an unrelated application's private virtual environment unless you intentionally trust and maintain that installation.

#### Edge TTS version checks and HTTP 403

Use **edge-tts 7.3.1 or newer**. Upstream [7.3.0 added the newer connection protocol](https://github.com/rany2/edge-tts/releases/tag/7.3.0), and [7.3.1 fixed server-date parsing](https://github.com/rany2/edge-tts/releases/tag/7.3.1). Updating this Obsidian plugin does not update the separately installed helper.

Run `edge-tts --version`. For a pipx installation, run `pipx upgrade edge-tts`; for a Python installation, use `py -m pip install --upgrade edge-tts` with the same Python environment that owns the configured executable. If several copies are installed, verify the version using the exact executable path configured in the plugin, not just the command found by your terminal.

`HTTP 403` / `WSServerHandshakeError` means the service rejected the connection. An outdated helper is one known cause, but not the only one. After upgrading, fully restart Obsidian and test a short non-sensitive sentence. If it still fails, check the system clock and network/proxy configuration or choose another speech engine. Do not disable certificate verification. A working voice list alone does not confirm that speech synthesis works. When reporting errors, remove document text, local paths and request URLs/tokens from screenshots or logs.

Privacy note: Edge mode sends each text chunk to Microsoft Edge TTS. Microsoft's Edge Read aloud privacy documentation says text and generated audio used for online conversion are deleted immediately after conversion, but the third-party `edge-tts` calling interface used by this plugin does not expose an explicit ZDR guarantee for plugin requests. Treat it as online processing without a guaranteed ZDR control, and keep `Speech engine` set to `Local CosyVoice` for private or sensitive notes. See [User data and privacy in Microsoft Edge](https://learn.microsoft.com/en-us/microsoft-edge/privacy-whitepaper/).

### Store Azure and OpenRouter API keys

On Obsidian 1.11.4 or later, the recommended and default `API key storage` choice is `Obsidian SecretStorage`. Use the secret control on the plugin settings page to create or select a secret containing the raw API key. Only that secret's identifier is saved in this plugin's `data.json`; the key value remains in Obsidian's vault-specific local secret store.

For an older Obsidian release or an existing file-based setup, select `External one-line key file`. Create a plain-text file outside every Obsidian vault, put the key on its only non-empty line, and do not sync, commit, or share the file. An existing configuration with a key-file path is migrated to this compatibility mode automatically.

### Configure Microsoft Azure Speech

Azure mode uses the official real-time Speech REST endpoint and supports Azure public cloud and Azure China operated by 21Vianet. Create a Speech resource in the intended cloud, then note its region and one subscription key. The required HTTPS request, SSML body, authentication header, and audio output header follow Microsoft's [text-to-speech REST API reference](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-text-to-speech).

If you select the external key-file fallback, a suitable path is:

```text
%LOCALAPPDATA%\note-reader-cosyvoice\azure-speech-key.txt
```

Then open `Settings -> CozyCat Read Aloud`:

1. Set `Speech engine` to `Microsoft Azure Speech`.
2. Enable `Allow Azure online processing`.
3. Select `Azure public cloud` or `Azure China operated by 21Vianet`.
4. Enter the resource region, such as `eastasia`, `southeastasia`, `chinaeast2`, or `chinanorth3`.
5. Choose `Obsidian SecretStorage` and create/select the Azure key secret, or choose the external file option and enter its absolute path.
6. Choose a common voice preset or enter a custom Azure voice ID.

Presets include Mandarin Chinese `zh-CN-XiaoxiaoNeural`, `zh-CN-XiaoyiNeural`, `zh-CN-YunxiNeural`, and `zh-CN-YunyangNeural`; Cantonese and Taiwanese Mandarin; common US English `en-US-JennyNeural`, `en-US-GuyNeural`, and `en-US-AriaNeural`; and common UK English `en-GB-SoniaNeural` and `en-GB-RyanNeural`. The default Edge and Azure voice is UK English female `en-GB-SoniaNeural`. Previously saved choices are not replaced.

The plugin derives the HTTPS host from the validated region and selected cloud; it does not accept a free-form Azure endpoint. Azure China endpoint differences are documented in [Azure Speech sovereign clouds](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/sovereign-clouds). Check the current [Azure Speech language and voice list](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support) if a voice is unavailable in your region.

### Configure OpenRouter TTS

OpenRouter exposes an OpenAI-compatible TTS endpoint that accepts text and returns raw MP3 or PCM audio. This plugin always requests MP3 and validates the HTTP status and `Content-Type` before saving it. See the official [OpenRouter TTS documentation](https://openrouter.ai/docs/guides/overview/multimodal/tts).

**Strict endpoint filter** adds a further restriction. After each plugin load, click **Refresh catalog** in OpenRouter settings. A successful check is valid for one hour. On expiry, the next strict synthesis that needs the catalog triggers a recheck, not a background polling schedule. Public queries send neither text nor API keys. Only available endpoints explicitly listed without safety retention qualify. If the refresh fails or no eligible route can be confirmed, synthesis stops without falling back to ordinary routing. Refresh manually after a failure, or select a different model if none qualifies. [Setup and account settings](guide.md#openrouter)

The plugin retries temporary `408`, `425`, `429`, `500`, `502`, `503`, and `504` responses and transient network failures up to three total attempts with short bounded delays. It does not retry credential, model, voice, privacy-policy, malformed-request, or unexpected-content errors. A final `HTTP 502` therefore indicates that OpenRouter or its upstream provider remained unavailable after the limited retries, rather than normally indicating an unsupported text character.

Create a dedicated API key in [OpenRouter API Keys](https://openrouter.ai/settings/keys). Use a low spending limit and an expiration date where appropriate. If you select the external key-file fallback, a suitable path is:

```text
%LOCALAPPDATA%\note-reader-cosyvoice\openrouter-api-key.txt
```

Then open `Settings -> CozyCat Read Aloud`:

1. Set `Speech engine` to `OpenRouter TTS`.
2. Enable `Allow OpenRouter online processing`.
3. Choose `Obsidian SecretStorage` and create/select the OpenRouter key secret, or choose the external file option and enter its absolute path.
4. Choose a built-in ZDR-compatible model and one of its voices, or enter custom IDs.
5. Keep OpenRouter account-level input/output logging and input/output data sharing disabled.

On desktop and mobile, the default OpenRouter model is **Kokoro 82M** (`hexgrad/kokoro-82m`) with **Emma** (`bf_emma`, UK English). An update never replaces a saved model or voice. If you pick a different model, the plugin selects that model’s default voice. Voice IDs are model-specific. The Fish preset remains available, but a request requires an eligible route. ElevenLabs defaults to `Sarah`.

- `microsoft/mai-voice-2.1-flash`: defaults to UK English female `en-GB-Emily:MAI-Voice-2.1-Flash`. Ten curated OpenRouter-listed voices cover Mandarin Chinese, UK English and US English, with male and female choices. OpenRouter lists 97 voices across 23 languages at `$15/M characters`; this model appeared in its speech + ZDR directory on 2026-10-02. See the [model page](https://openrouter.ai/microsoft/mai-voice-2.1-flash).

- `microsoft/mai-voice-2-flash`: defaults to US English female `en-US-Harper:MAI-Voice-2`, the ID listed by OpenRouter for this model. Other Microsoft-published US English and Mandarin voices remain compatibility presets.
- `microsoft/mai-voice-2`: defaults to US English female `en-US-Harper:MAI-Voice-2`; additional US English and Mandarin Microsoft ShortNames remain compatibility presets when omitted from OpenRouter metadata.
- `google/gemini-3.1-flash-tts-preview`: offers 12 curated presets from the 30 voices exposed by OpenRouter and defaults to `Sulafat`, which Google describes as warm and lists as female in its [Cloud TTS voice table](https://docs.cloud.google.com/text-to-speech/docs/gemini-tts). Actual delivery and accent can vary.
- `fish-audio/s2.1-pro`: six public Fish Audio voice-reference presets: Mandarin Chinese female and male, US English female and male, and UK English female and male. The default is a UK English female voice.
- `hexgrad/kokoro-82m`: default model with 12 presets covering Mandarin Chinese, US English, and UK English, with male and female options for each group. Its default is UK English female `bf_emma`.

Fish voice presets use 32-character public Fish Audio reference IDs; Kokoro keeps its own short voice IDs. OpenRouter's model metadata does not enumerate Fish presets, so the plugin offers curated IDs from Fish Audio's public voice library; if an upstream endpoint rejects a preset, the custom voice field remains available for another verified ID. Fish Audio voices may have separate usage rights; check the voice page before using one beyond personal reading.

OpenRouter currently lists Fish S2.1 Pro at `$15/M UTF-8 bytes`, compared with `$15/M characters` for MAI-Voice-2 Flash and `$22/M characters` for MAI-Voice-2. English ASCII text is roughly one byte per character, so Fish is near MAI Flash for English; Chinese Han characters commonly use three UTF-8 bytes, making an all-Chinese million-character estimate roughly `$45`. Kokoro is the low-cost choice: OpenRouter currently shows provider-dependent rates starting around `$0.62/M characters` (another listed provider is `$4/M characters`). The route actually selected under the plugin's ZDR restriction may have a different rate; actual prices depend on the serving endpoint and can change. See the [Fish S2.1 Pro](https://openrouter.ai/fish-audio/s2.1-pro), [Kokoro 82M](https://openrouter.ai/hexgrad/kokoro-82m), [MAI-Voice-2 Flash](https://openrouter.ai/microsoft/mai-voice-2-flash), and [MAI-Voice-2](https://openrouter.ai/microsoft/mai-voice-2) pages for current rates.

The settings page shows model characteristics and only the presets for the selected model. Model, voice, and ZDR endpoint availability can change. Fish and Kokoro appeared in OpenRouter's `speech + ZDR` model-filter check on 2026-09-23; this means each had at least one advertised ZDR endpoint at that time, not that every provider endpoint has the same retention policy or that availability is permanent. OpenRouter defines `zdr=true` as returning models with ZDR endpoints, and the plugin also enforces this restriction on every synthesis request. See the live [`speech + ZDR` model API](https://openrouter.ai/api/v1/models?output_modalities=speech&zdr=true) and [OpenRouter's API documentation](https://openrouter.ai/docs/api/api-reference/models/get-models). Fish presets link to public entries in the [Fish Audio voice library](https://fish.audio/discovery/), and Microsoft's [MAI voice catalog](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-voices) supplies official MAI ShortNames. Gemini voice names follow [Google's TTS voice list](https://ai.google.dev/gemini-api/docs/speech-generation). Custom model IDs remain available, but a model with no eligible ZDR endpoint returns an error because the plugin never relaxes its privacy routing rules.

Settings include **Find a custom voice ID** with model-page and voice-catalog links appropriate to the selected model. Select **Custom voice**, then paste a supported ID into **OpenRouter TTS voice**. For MAI, include the complete model suffix (for example `en-GB-Harry:MAI-Voice-2.1-Flash`); for Fish, use a public voice-reference ID. A provider's full catalog may include voices not accepted by the corresponding OpenRouter endpoint.

## Model Storage, Other TTS Engines, And Chunk Limits

This plugin does not download models. Plan storage for the local TTS runtime before installing a voice model:

- Current CosyVoice model repositories are often several GB each. As of 2026-06, public Hugging Face examples range from about `2.5 GB` for a 300M model to about `9 GB` for a 0.5B CosyVoice3 model.
- Reserve more than the raw model size. A practical starting point is `10-20 GB` for one model and `30 GB+` if you keep multiple models, source checkouts, Conda environments, and caches.
- Put model files and caches on a local SSD when possible. Avoid syncing model folders through cloud-drive clients.

The configured script can call another local TTS engine instead of CosyVoice if it follows the same wrapper contract: read UTF-8 text from `-InputPath`, write a valid WAV file to `-OutputPath`, accept `-Speed`, and exit non-zero with a clear error on failure. Check the other model's license, language coverage, audio format, speed controls, startup latency, and whether it sends text outside your machine or trusted local network.

The Edge, Azure, and OpenRouter online modes are separate from the local wrapper contract. They write temporary MP3 files and use their corresponding voice setting. OpenRouter may ignore `Speed` for models whose provider does not support that parameter.

Use `Local chunk limits` to balance local startup latency and synthesis stability:

- CPU-only or low-end GPU: start with `30,60,90,120,160,200`.
- Mid-range GPU: use the default `40,80,120,160,280,320`.
- Faster GPU or low-latency local service: try `80,140,220,320,480,640`.
- If synthesis times out, fails, or the first audio takes too long, lower the numbers. If speech sounds too fragmented and your model is stable, raise them gradually.

`Online chunk limits` applies to online reading. The default `200,400,800` means up to 200 characters for visible segment 1, 400 for segment 2, and 800 for each later segment, subject to provider limits. These are sequential caps, not three presets or word counts. Boundaries can produce shorter segments. A visible segment can contain several audio requests; smaller caps do not necessarily eliminate waiting.

**Playback and interface > Online playback buffering** offers three modes. **Balanced** (default, formerly prefetch `1`) prepares one future audio part. **On demand** (formerly `0`) sends nothing early. **Continuous listening**, enabled explicitly for the next session, groups audio by sentences around a soft 220-character target and adapts a 12-35-second buffer target to playback speed and recent synthesis times. It prepares at most three future parts / 900 speech characters, without changing visible segment numbers. Long sentences may exceed the soft target; provider hard limits still apply. Existing users keep their choice; export is unchanged.

HTTP speech engines use at most two synthesis operations; local and Edge helper processes remain serial. Latest queued navigation targets take priority, but already-sent requests can still occupy slots and be billed even when skipped. Continuous listening can increase request counts and unused synthesis. A failed speculative request is not repeatedly resubmitted by buffer checks; reaching that part can retry it. HTTP 429 responses reduce the session concurrency to one and delay queued work. No mode guarantees uninterrupted playback. See the [offline buffering benchmark](listening-buffer-benchmark.md) for reproducible simulation results, not live-provider speed claims.

Balanced normally synthesizes each segment in one request, not one request per sentence. Quick start and provider hard limits can produce several audio parts; playback plays them in order rather than waiting to merge the entire document. Continuous listening can group several sentences into each smaller request. Open **How buffering works** below the mode selector for technical limits and caveats.

In Balanced mode, a quiet inline suggestion can appear after a five-second natural gap, or two three-second gaps in one reading session. It excludes startup, navigation, pauses, PDF extraction time and speech request failures. It appears at most once per app instance, never changes modes automatically, and offers **Buffer settings**, **Don't show again**, and a close button. Re-enable it under **Playback and interface > Advanced options**. The suggestion makes no network requests and stores no note text.

For MiMo, OpenRouter and Azure, after 8 seconds the player shows the elapsed wait and **Retry current part**. The open mini outline for the document being read offers the same controls, without opening the main toolbar. If the button is disabled, the wait row explains why. It becomes available after at least 15 seconds of foreground waiting with no request progress for 15 seconds, or when the same request has spent 60 seconds in the foreground, even if data is still arriving. Time paused, prefetching, or waiting on an earlier attempt does not count toward the minute. A confirmed manual retry discards any data received and resends only this audio part, once. It may not be faster, and a paid provider may charge for both requests. Pause and rate limits still prevent a manual retry.

Prepared audio and in-flight requests are reused within the reading session. The scheduler retains up to 256 ready part references; temporary files keep the existing cleanup policy. Changing synthesis settings continues to follow the existing session snapshot behavior. Playback buffering and temporary export segments are separate.

**Optional device audio reuse:** in Export and storage, **Reuse audio on this device** is off by default. It keeps online speech in device-local IndexedDB, outside the vault, for up to 24 hours / 64 MiB / 128 parts (8 MiB per part). Expired audio is removed on use, on enabled startup and every ten minutes while enabled. Matching text, model, voice, pronunciation and enabled context can reuse audio without another synthesis request. Keys are hashes; note text, titles, paths and credentials are not stored as records. The audio itself can contain sensitive content and is not encrypted by this plugin; OS backups may include it. Disabling the option or **Clear reusable device audio** clears this separate cache without deleting exports or stopping current playback. System/local-model speech and exports do not use it. Storage failure falls back to ordinary synthesis, which may incur fees. Cache reuse removes synthesis waiting on a hit, not audio loading or document parsing time.

Run **Copy playback waiting-time summary** for bounded numeric, memory-only diagnostics. Nothing is uploaded or automatically saved; text, filenames and keys are excluded. `sessionToPlaying` includes prior preparation for text and PDF starts; progressive PDFs also measure source waits separately. `textPreparation` and `startupCleanupWait` help identify local preparation and initial cache-cleanup waits, alongside queue, synthesis preparation, foreground wait, audio-load and part-gap timings. These phases can overlap; do not add every aggregate together. Switching sessions cancels old playback before waiting for its position save, PDF release and session-file deletion; the latest requested start wins. Playback events approximate the first sound, not physical speaker output. First synthesis still depends on the provider and network; waiting is not eliminated.

In a long-wait entry, `transfer` describes the most recent relevant request attempt, which may have started as prefetch or been cancelled before completion. It records the time to the first nonempty response body chunk, observed bytes and the longest interval between two nonempty chunks. Missing timing observations are `null`. Fixed engine and buffering-mode labels help compare cases; the timings do not identify whether a delay was at the provider or on the network.

## Commands

Search for these English labels in the command palette. For the Chinese interface, see [the Chinese command list](reference.zh-CN.md#使用方式).

| Task | Common commands |
| --- | --- |
| Controls | Open voice reader controls; Toggle reading toolbar in current note, PDF, HTML or web page |
| Start or resume | Read current note, PDF, HTML or web page aloud; Read selection aloud; Read from selection aloud; Resume reading current note, PDF or HTML |
| Playback | Pause or resume voice reading; Seek backward 5 seconds; Seek forward 5 seconds; Move to previous reading chunk; Move to next reading chunk; Sleep timer; Stop voice reading |
| Other reading modes | Toggle focus reading / Narrator document; Read saved Copilot chat |
| Practice | Shadowing; Replay sentence or current audio part; Replay previous sentence |
| PDF | Read current PDF aloud; Read current PDF from selection aloud; Preview the current PDF page for reading; Preview selected PDF text; PDF outline and bookmarks |
| Export | Export audio from current note, PDF, HTML or web page; Export audio from the current note and insert it; Retry pending audio export merge only |
| Waiting for audio | Retry current audio part; Copy playback waiting-time summary |

**Playback speed and synthesis speed are separate.** The player’s 0.5× to 3× setting applies to current and subsequent playback without resynthesis. It is not baked into exports. For engines that support it, **Playback and interface → Synthesis speed** (0.5 to 2) affects newly generated speech and can affect exports. System speech, BYOK and ElevenLabs models through OpenRouter use normal synthesis speed and hide that slider. MiMo interprets speed as an instruction, not an exact rate.

## Audio Export

Choose **Export audio** in a Markdown note, text-based PDF, local HTML file or loaded Web viewer page. Choose the entire document, selected text only or from selection to end. The latter two require a usable selection. After local extraction and matching, review the scope, engine, segment count, character count and vault destination. Check the confirmation box before starting. Only Markdown supports inserting the result directly.

System speech, local CosyVoice, MiMo and OpenAI Realtime combine PCM WAV segments into one WAV file. Edge, Azure, and OpenRouter combine validated MP3 frames into one MP3 file. `Audio export save location` can use Obsidian's attachment folder (the default), the source file's folder, or a custom vault folder. Entire, selected, and remaining exports use filenames such as `Note name - narration.mp3`, `Note name - selection narration.mp3`, and `Note name - continued narration.mp3`, with a numeric suffix when needed. For Markdown, `Export & insert audio` embeds the result at the current cursor or appends it to the original note. PDF export saves an audio attachment only because a PDF cannot be edited to insert an Obsidian embed.

Export synthesizes segments in order, without playback prefetch or the reusable device cache. If it fails, check which stage the message describes.

### Interrupted synthesis

1. **Look for a message that audio was kept for 30 minutes.** Keep the plugin loaded. Within 30 minutes of the interruption, go back to the same source and repeat the original export action and scope. For selections, select the same text at the same position. Do not try another export first.
2. Check the reused segment count, remaining segments and remaining characters. For example, if 7 of 12 segments were completed, confirming again requests only the last 5. New requests and earlier failed attempts may be billed.
3. If the source, selection, segmentation, engine configuration, consent or kept files no longer match, resumption stops. It does not silently restart a paid export from the beginning. Cancelling the resume, failed validation, expiry, clearing temporary data or unloading the plugin discards the pending work. Without a reuse notice, a new confirmation may cover the full range.

Only the matching digest, paths, file state and deadline are kept in the in-memory resume record. Completed audio is in local temporary files. You cannot resume across restarts. Pressing Stop is not a way to save a checkpoint.

### Failed merge or save after synthesis

If the message says all segments were kept, choose **Retry merge only** in the control panel or use the corresponding command. This does not make a TTS request. Another export is blocked until the retry succeeds or **Clear temporary data** discards the segments. This is separate from the 30-minute synthesis recovery above. Check the destination before retrying because a write that has started cannot be recalled.

## Timer and media keys

**Sleep timer.** During reading, click the moon in the right sidebar player, run **Sleep timer** from the command palette, or choose **Sleep timer** in the top toolbar’s **More controls** or the docked outline’s **Outline options**. These entries share one timer. The sidebar shows the countdown or stopping point. Reopen any entry to change or cancel it.

**15, 30 or 60 minutes** count elapsed time, including pauses. The timer stops reading and clears when the session ends. System sleep or app suspension may delay the stop.

**Stop after current chapter** looks for the next usable Markdown heading or PDF outline entry, including a possible subheading. Try opening a PDF’s outline before starting playback. The last identified section ends at the end of the reading range. Without chapter information, the menu offers **Stop after segment (no chapter found)**. A stop within audio may be estimated from text position, not timed to a specific word. To include subsections, select a section range in the outline instead.

**Fade-out.** When the player can adjust volume, a timed stop fades over the final five seconds. A chapter or segment stop uses a shorter fade of up to 2.4 seconds when the remaining audio duration is known. On expiry the audio goes silent before stopping. Cancelling during the fade instead restores the current playback level, including any volume changes you made.

**Volume leveling** is off by default. It reduces louder audio parts locally from the next segment without boosting quiet ones or changing the saved volume or exported audio. If the system controls volume, player volume, leveling and fade-out may be unavailable. Use the device volume controls. The timer still stops reading.

**System media keys and Bluetooth headsets.** The plugin requests control only once reading audio plays, not for voice tests or exports. It yields to an existing media session. Play, pause and stop control this reading. Previous and next track change reading segments. Back, forward and system scrubbing seek within the current audio part; the default step is five seconds when the device supplies no interval. The media title is the plugin name, not the document name or text.

Not all devices expose these buttons. If another player takes over, use the in-app toolbar. Headset controls cannot start a different document after the reading session ends.

## Keyboard And Progress Seeking

When the `Voice Reader` control panel is focused, Space pauses or resumes reading, and Left Arrow or Right Arrow seek backward or forward in 5-second steps while audio is available.

**Replay** is available in More controls, More actions and the command palette. Reliable cues allow replaying the current sentence and, if its audio and timing are available, the previous sentence. Without cues, replay returns to the current audio part's start. It does not guess sentence boundaries or resume paused playback.

**Shadowing** is off by default and lasts for one reading. Open it from the same menus or the command palette. Loop the current sentence, play each sentence 2, 3 or 5 times in total, or loop a selection-only reading. Leave no gap, wait 1, 2 or 3 seconds, or match the playback length between passes. Choose **Off** to continue normally.

Repeats reuse the audio. Starting in sentence mode can increase the number of initial synthesis requests. Buffered audio without reliable sentence timings and sentences split by length limits repeat by audio part. If any part of a selection is no longer available, the loop ends instead of sending the text again.

Previous, Next and the overall slider preserve pause. While paused, an unprepared target waits for Resume before starting synthesis. Requests already sent are not recalled. Explicit commands like Read from this section still start playback.

Both overall timelines use measured audio durations when available and estimates otherwise. PDFs count only parsed content. Hover or drag to preview time, available headings or page numbers, and an excerpt. Release to seek; unprepared parts use proportional estimates and may require a wait. The lighter track shows contiguous prepared audio, not pending requests. The separate segment slider still seeks within the current segment.

**Playback and interface → Playback** offers two opt-in settings: rewind 1 or 2 seconds after a pause of at least 30 seconds (same seekable audio only, not after manual navigation), and natural pauses at recognized structural boundaries. Punctuation cues depend on the voice; they do not alter files or exports. At 1.5x or faster, continuous listening may shorten unsent transitions based on preparation speed and buffer coverage. This can increase requests and cost without raising prefetch limits.

**Set pronunciation** from selected text via the Markdown editor or PDF context menu, or the command palette. Saving enables the dictionary for future readings. Rules are stored in plugin settings. Online services receive the substituted text. Do not add credentials or private passages to the dictionary.

## PDF Reading

Open a PDF stored in the vault, then click `Read file` in the control panel or run a PDF-capable command. Text extraction happens locally page by page. Once enough text for the first configured chunk is available, synthesis and playback can begin while later pages continue parsing. Stop ends playback and further parsing and attempts to cancel outstanding synthesis. Sent requests may still be billed.

**Preview the current PDF page for reading** is available under the PDF toolbar's **More controls** and in the command palette. It shows the current page after applying the reading filters and formula rules, with deferred footnotes shown separately if enabled. Whole-document segmentation can span pages. The preview runs locally and does not start playback, call a speech API, or change the PDF.

Select text in the PDF text layer. **Read selection** reads just that text. **Read from selection** or **Read current PDF from selection aloud** starts there and continues to the end. The reader checks text and available page coordinates to distinguish repeated phrases. If the selection or starting point cannot be verified, it asks you to select again instead of starting at the top of the page. Wait for the page to render and select a slightly longer phrase in one column.

The PDF must contain selectable embedded text. Password-protected, damaged, scanned, or image-only files cannot be extracted; run OCR or unlock the file first. The reader uses text coordinates to recognize common two-column pages and read each vertical band left column before right column, while treating full-width headings as boundaries. Unusual layouts, rotated text, sidebars, and complex tables can still require a manual selection start or a better-tagged source PDF.

**Check the layout.** Margin detection accounts for the position of the cropped page area. On rotated pages or when coordinates are unreliable, uncertain text is generally kept. Footnote separators and formula overbars depend on line and glyph positions; not every horizontal line is a formula. If the preview omits body text, try disabling **Skip PDF headers and footers** or restoring the original order with footnotes, then preview again.

Use `Resume file` in the control panel or `Resume reading current note, PDF or HTML` in the command palette. PDF resume checks the file timestamp and locates the saved anchor on its page. Markdown and HTML resume match the saved text anchor. If the location cannot be reliably matched, reading does not start automatically; choose a new selection or read from the beginning.

### PDF Outline And Bookmarks

PDF panes also offer a toggleable reading toolbar from the pane's **Reading toolbar** action or the toolbar command. It follows the ribbon's sidebar/toolbar/both preference and provides playback, segment/5-second seeking, progress, speed, volume, selection scopes and the mini outline. The separate bookmark editor remains available from the sidebar and command palette. Bookmark titles missing a section number recover it from a unique matching heading in the PDF; unverified numbers are not invented.

Open a PDF to see its headings in the sidebar's **Document outline**. The bookmark icon opens **PDF outline and bookmarks** (also available as a command). Existing PDF bookmarks take priority. Without them, headings are inferred locally from numbering and typography; review automatic results before use. You can edit titles/levels, exclude entries, jump to a section, read only that section, or continue from it. Analysis does not call a speech API.

Saving requires confirmation. Choose keep, merge, or replace for existing bookmarks. The default saves a `.bookmarks.pdf` copy beside the original. **Overwrite original PDF for bookmarks by default** is an optional setting, also adjustable per save. Overwriting first creates and verifies a `.before-bookmarks.pdf` backup; existing files get a numbered suffix. Concurrent source changes abort saving. Encrypted, restricted, or signed PDFs are rejected. Automatic headings and bookmark-derived reading boundaries can be imperfect; scans need OCR. Review the saved copy before adopting it, especially with third-party annotations.

## HTML Reading

1. Install **HTML Reader**: **Settings -> Community plugins -> Browse -> search "HTML Reader" -> Install -> Enable**, then open a vault-local `.html` or `.htm` file in it. See [HTML Reader's installation guide](https://github.com/nuthrash/obsidian-html-plugin). This is the supported local HTML view for selections, from-selection reading, toolbar, highlighting and outline navigation; other HTML-viewing plugins are not guaranteed compatible. Whole-file text extraction reads the local file directly.
2. Choose `Read file` to read the extracted body, `Read selection` to read only highlighted text, or `Read from selection` to continue from its start to the end. Selection offsets come from the rendered document, so repeated phrases are not located by a first-match text search. The HTML Reader frame must be accessible; an unavailable selection produces a notice instead of reading a different document.
3. Playback speed, volume, seeking, first-segment startup parts, and bounded prefetch use the existing controls. `Export audio` supports the same three scopes and mandatory confirmation. No extra converter or executable is needed.

HTML markup is always parsed, independent of `Strip Markdown`; decoded literal comparison signs are preserved. Extraction preserves headings, paragraphs, lists and table-cell text, but does not attempt CSS visual-order reconstruction. This path covers static local HTML, not MHT/MHTML archives, nested frames, scanned/image-only pages, or content that requires scripts to generate it. Web viewer support uses the separate path below. Do not enable scripts or weaken HTML Reader's security settings for this feature. Whole-file extraction is limited to 50 MiB of source and five million readable characters. HTML resume uses a short text anchor; if the anchor disappears after editing, reading restarts from the beginning with a notice.

## Web page reading

1. Enable Obsidian's desktop core [Web viewer](https://obsidian.md/help/plugins/web-viewer) and open an HTTP/HTTPS article in it. Chrome/Edge tabs outside Obsidian are not supported.
2. Use `Read file` for the loaded article, `Read selection` for highlighted text, or `Read from selection` to continue from the exact DOM selection. Obsidian's Reader view is also supported. For a cluttered page, switch to Reader view before reading.
3. `Export audio` offers entire article, selected text, and from-selection scopes. Review the character count, planned requests and vault save path before confirming. Web audio is an attachment; `Export & insert audio` remains Markdown-only. A web page has no note folder, so the same-folder setting uses the vault root.

Whole-page extraction uses bundled Mozilla Readability on an inert copy of the loaded visible content, falling back to visible body text when no article is found. Selection offsets use original DOM nodes rather than matching repeated phrases. From-selection reads the remaining readable DOM flow, which may include visible non-article material; Reader view is preferable for complex pages. Scripts, frames, navigation, forms, editable fields and hidden content are excluded from text extraction. The extractor does not request additional pages/resources, read cookies or browser storage, or expose API keys to the page. Normal website browsing still makes network requests and may run the website's scripts; this is not offline browsing or a guarantee that visible page content contains no sensitive information.

Extraction runs only after a reading/export action, not in the background. Online TTS still requires the selected engine's existing explicit consent and sends the extracted text to that service; OpenRouter still enforces ZDR routing. Web URLs, text and resume positions are not saved in reading history. Temporary speech text/audio use the existing cleanup policy; confirmed exports are saved to the chosen vault location. Closing, navigating or reloading a page invalidates its pending selection/export context. A page is bounded to five million readable characters and 200,000 visited nodes; extraction errors stop rather than silently reading a different note. Unloaded/infinite-scroll content, nested frames, shadow DOM, canvas/image-only text and CSS visual reordering are not covered. This desktop adapter uses Web viewer internals verified with Obsidian 1.13.7, not a stable public Web viewer plugin API; older apps keep local reading but may not have the web feature.

## Development

Source modules live under `src/`. Build and run all tests before publishing:

```powershell
npm install
npm test
```

The build bundles `src/main.js` and its local modules into the single root `main.js` required by the Obsidian Community installer. `obsidian` remains an external runtime dependency supplied by the host application.

## Shared Package Contents

The install package contains only:

- `manifest.json`
- `main.js`
- `styles.css`
- `README.md`
- `INSTALL.md`
- `LICENSE`

It intentionally excludes `data.json`, legacy `cache`/`last-error.log` files, system temporary data, secrets, and local test files.

## License

MIT.
