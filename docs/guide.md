# CozyCat Read Aloud: desktop guide (3.3.1)

[Home](../README.md) · [简体中文](guide.zh-CN.md) · [Detailed reference](reference.md) · [Changelog](../CHANGELOG.md)

Jump to [system speech](#system-speech), [MiMo](#xiaomi-mimo), [Edge](#edge-tts), [OpenRouter](#openrouter), [OpenAI](#openai-realtime), [a local server](#local-speech-server) or [other APIs](#other-speech-apis). For installed models, see [local CosyVoice](local-cosyvoice-setup.md).

## Quick start for 3.3.1

1. **Test a voice.** On Windows and macOS, start with **System speech**. On Linux, choose and configure an engine under **Speech engine** first. Use **Test voice** to hear the sample. Online services require separate permission.
2. **Start listening.** Open a note, choose a scope on the reading toolbar and press Play. Choose **0.5× to 3×** in the player’s speed menu. Leave **Synthesis speed** alone if you just want faster playback.
3. **Set a stopping point.** While reading, click the moon in the right sidebar player or run **Sleep timer** from the command palette. Choose **15, 30 or 60 minutes** or **Stop after current chapter**. The player shows the countdown or stopping point.
4. **Find a setting.** Change the interface language in the settings header. Search for “voice” or “buffer” to jump to a setting, even inside a collapsed group. Changing languages does not change the voice.

**Sleep timer.** You can also use **More controls → Sleep timer** on the top toolbar or **Outline options → Sleep timer** in the docked outline. All four entries control the same timer. Pauses count toward a timed stop. Without a usable heading or PDF outline, **Stop after segment** stops at the end of the current reading segment, which may differ from a paragraph. To hear a specific section, choose **Read this section only** in the outline.

**Fade-out and volume.** On supported devices, audio fades over the last five seconds of a timed stop, or briefly before a chapter or segment ends. The reader stops without turning the volume back up. To keep listening, reopen the menu and cancel the timer. This restores the current playback level. If the system controls volume, the player slider, **Volume leveling** and fade-out may be unavailable. Use the device controls. The timer can still stop reading.

[Timer and media keys](reference.md#timer-and-media-keys) · [Resume an export](#resume-an-export)

## Reading controls

### Start reading

Open a note, text PDF, local HTML file or a loaded Web viewer page. Open the reader sidebar or toolbar, choose **whole document**, **selection**, or **from selection**, then start playback.

**For local HTML:** first install and enable [HTML Reader](https://community.obsidian.md/plugins/obsidian-html-plugin) from **Settings -> Community plugins -> Browse**, then open a vault-local `.html` or `.htm` file in it. HTML Reader is required for HTML selections, reading from a selected position, and the original-page toolbar, highlighting and outline navigation. Whole-file text extraction itself does not depend on that renderer. External web pages use Obsidian's built-in **Web viewer**, not HTML Reader.

Use the player to pause, resume, adjust volume, change segments and seek. Changing playback speed does not resynthesize prepared audio. The player’s speed and volume are not applied to exported files.

**Change the voice.** Choose the speech icon next to playback speed, or open **More** in a narrow pane. Pick a preset for the current engine. Audio already playing or buffered keeps its voice; the next synthesis uses your new choice. For a custom API, open **Voice settings** to review the profile and confirm the new voice.

### Word highlighting

Under **Reading text highlight**, choose **Current word** or **Sentence + current word**. These experimental options work with matched Markdown and selectable PDF text. Missing timing or uncertain positions keep sentence or passage marks. Existing audio is not synthesized again for highlighting.

Windows system voices can supply word boundaries. Compatible Edge TTS installations use the Python environment associated with the launcher. Azure receives timing over a secure WebSocket on the configured regional host, with the key in the request header. If the connection is blocked, switch to sentence mode. Selected OpenRouter models return timing alongside audio without changing privacy settings. MiMo requires a separate [local helper build](#xiaomi-mimo).

### Shadowing

**Practice speaking.** Open **More controls → Shadowing** before you start. Try **Each sentence: 3 plays** with **Match playback length** to leave yourself time to speak. To practice a whole passage, choose **Loop selection**, select the text and play it.

**Practice without opening settings.** While shadowing, step between sentences or audio parts, pause, skip a wait or exit. Recalling the repeat count and pause is optional; a new reading never enters practice automatically. With floating controls enabled, pick up to three actions in **More floating control options**. Replay, Locate, Previous/Next segment and practice actions are available. The extra buttons stay hidden until selected or if space is tight.

### Text and PDF previews

**Selections.** If the reader cannot verify the selected text or its starting point, return to the source and select it again. For a PDF, wait for the text layer to load and select a distinctive phrase in one column. The reader won’t start at the top of the page instead.

**Extracted text.** Text from PDFs, HTML and OCR is not parsed as Markdown. For example, `100%% finished` won’t cause the rest of a passage to be treated as a comment.

**Markdown footnotes.** With **Strip Markdown** on, the reader skips markers such as `[^1]` but keeps the note text in `[^1]: Source details` and inline notes such as `^[A short explanation]`. PDF footnotes use separate layout settings.

**Mixed Chinese and English.** A short formula follows the surrounding sentence. For example, `$x > 0$` can read as “x 大于 0” in Chinese or “x greater than 0” in English. An abbreviation like `SOC` in a Chinese sentence won’t by itself trigger an English reading. When the context is unclear, the reader uses **Math reading language**. Your selected voice stays the same.

**Parentheses in prose.** Keep the words with natural pauses, leave punctuation unchanged, or omit asides. Check the local preview before omitting important details.

**Check a PDF before listening.** In **More controls** on the PDF toolbar, preview the current page or selected text. Both commands work locally and can show examples of detected changes.

For two-column, cropped or footnote-heavy pages, compare the preview with the source. If filtering removes body text, turn off **Reading content → Skip PDF headers and footers** and start reading again. Scans without a usable text layer need OCR first.

### Playback keys

**Media keys and Bluetooth headsets.** Start reading in the plugin first. Depending on your device, you can play, pause, stop, move to the previous or next segment with the track buttons, or seek within the current audio part. The system progress bar is not the whole document. Headset buttons cannot start a new reading after Stop. If another player controls the media keys, use the reading toolbar.

**Keyboard playback:** In the PDF you are listening to, press **Space** to pause or resume, **Left Arrow** to go back five seconds, or **Right Arrow** to go forward five seconds. The toolbar can stay closed. Seeking while paused does not resume playback. During buffering, the arrows do not turn the page. Stop reading or switch to another file and the keys work as usual. Switch back to the PDF while its session is still active to use the shortcuts again.

Open the reading toolbar or click a playback control to use **Left/Right Arrow** to move back/forward five seconds when audio is ready. This also works on the playback timelines and while paused. PDF search and forms, volume and speed controls, and modified key combinations keep their usual keys. In Markdown Reading view, playback shortcuts also work in the text while the toolbar is open; in Live Preview and Source mode they do not intercept typing.

### Mini outline and floating playback controls

The mini outline has a pause/resume button independent of the main playback toolbar. It follows the header's idle hiding by default; **Mini outline > More outline options > Playback button visibility** can keep it visible during reading instead. Touch screens always retain it. The optional **Floating playback controls** setting in **Playback and interface > Reading shortcuts** adds one lower-right control in the current Markdown/PDF/local HTML pane. It is off by default, appears only for an active/paused session, and never starts new speech. Both controls share the existing player state. [Controls and limits](mini-outline.md).

**More floating control options** includes opt-in **Show 0.25x speed step buttons**. They change playback without re-synthesis and briefly report the actual rate; repeated changes update one notice instead of stacking messages. They appear on desktop hover/keyboard focus, stay visible on touch and hide when space is insufficient. System speech without live rate control disables these buttons.

With speed buttons visible, **Right-click volume steps (10%)** is an additional option, off by default. Primary clicks keep changing speed; secondary mouse clicks adjust volume by ten percentage points within 0–100%. Both actions reuse one short notice and show current values in tooltips. Only these two buttons handle secondary clicks; document menus and touch long-presses are unchanged. Volume remains available at a speed limit, and the original volume slider is retained.

Under **Floating playback controls > More floating control options**, **Show stop reading button** is on by default. The options start collapsed; collapsing them does not disable Stop. Stop appears above Pause on desktop hover/keyboard focus and stays visible on touch. Collapsed chapter lines use accent color alone for reading, with no dot or thickness change.

Optional **Show 5-second seek buttons** adds Back/Forward beside Pause, with the same hover/focus and touch behavior. It is off by default; unsupported seeking is disabled, and the pair hides when it cannot fit. After unpinning/collapsing the outline, its entry follows the active document when switching notes and returning. Markdown/local HTML refresh only the active outline; PDFs reuse an available outline cache or keep an icon until opened. Explicit hiding and Floating TOC coexistence still win.

**An optional orange cat.** Turn on **Floating playback controls**, then open **More floating control options → Floating playback button style**. Choose **Orange cat · Static** or **Orange cat · Animated**. The cat listens with eyes closed and opens them when paused. The headphones stay still when reduced motion is enabled. The standard icon remains the default.

**Full-body orange cat.** Under More floating control options select the full-body style. Choose 48, 64 or 80 px, adjust the motion, allow dragging or rest after a 30-second pause. Dragging is off by default.

<img src="images/full-cat-demo.gif" width="336" alt="The orange cat listens, opens its eyes on pause, then rests on the book in light and dark themes">

Light and dark backgrounds, with the playback indicator on the right. The demo shortens the wait. With rest enabled, the cat settles down after 30 seconds on pause.

[See the floating controls in action](../README.md#floating-playback-demo).

### Context menu and floating toolbar

In Markdown **Live Preview** or **Source mode**, right-click to **Read aloud from here**; when text is selected, you can also **Read selected text**. PDF text also supports these menu actions: a selection takes priority; otherwise, reading starts near the clicked text, preferably at the sentence beginning within the same column. Blank space and images do not provide a text starting point. An unverified starting point is rejected rather than silently reading from the page beginning. Existing built-in PDF and PDF++ menu items are preserved. HTML and Markdown Reading view retain their reading-toolbar actions. Right-click reading keeps the current layout and does not open the sidebar. Controls already on screen continue to work.

For a floating speaker icon, separately install and enable the optional **Editing Toolbar** community plugin. Ordinary reading does not require it. In **Playback and interface**, enable **Floating toolbar reading icon** and choose its action: **Read selected text** (default), or **Read from selection** to continue to the document end. Both require a selection.

The context menu and floating icon have separate switches. CozyCat updates its own Editing Toolbar entry only when you explicitly toggle **Floating toolbar reading icon** or change its action. Starting the plugin, changing language or saving unrelated settings does not rewrite the toolbar. If the icon or label is stale, check that Editing Toolbar is enabled, switch the icon off and on, then select text again.

[Editing Toolbar demo](../README.md#editing-toolbar-demo) · [Right-click demo](../README.md#right-click-menu-demo)

### Resume an export

Check the scope, character count, segment count and destination before the first export. If it fails, use the message to decide what to do:

- **Synthesis interrupted, some audio kept:** keep the plugin loaded. Within **30 minutes**, return to the same source, select the same range and use the original export action. Look for the reused segment count and remaining work in the confirmation dialog. Confirm again to synthesize only the remainder. Cancelling discards the kept parts.
- **All segments synthesized, but the merge or save failed:** choose **Retry merge only**. This makes no new synthesis request.

Sent or failed requests may still be billed. If there is no reuse notice, review the cost as a new export. [Retention and cleanup](reference.md#audio-export)

## Voice setup and reading

Choose one service under **Settings → CozyCat Read Aloud → Speech engine**. **Test voice** reads the short sample on screen, not your note. Stop any active reading or export first. Use **Stop test** to cancel. Online tests may incur charges.

### System speech

On first install and after you reset **Speech engine** or all settings, Windows and macOS default to **System speech** without an API key. Linux shows **Setup needed** until you configure a supported engine. An update keeps your existing engine and voice.

1. Set **Reading method** to **System speech**, or click **Use system speech** in **Quick start**.
2. Keep **System default** or choose an installed voice. If you just installed one, click **Refresh**.
3. Click **Test voice**, then open a note and press **Play**.

On Windows, consecutive segments can share a local SAPI process. No setup is needed. The process exits when idle and can restart on demand.

Choose an offline voice to keep the text on your computer. Windows Narrator's Natural and Natural HD voices aren't available through the plugin. [Find compatible system voices](reference.md#system-voice-details)

### Xiaomi MiMo

1. Create a **regular API key** in the [MiMo console](https://platform.xiaomimimo.com/), not a Token Plan key.
2. Choose **Xiaomi MiMo** under **Speech service** and store the key using **Obsidian SecretStorage**.
3. Read the notice and enable **Allow MiMo online processing**.
4. Keep the default **Bing Tang / 冰糖 (Chinese female)** or select another voice, then try a short selection. **Bai Hua / 白桦** remains available for Chinese and English. Existing voice choices are preserved.

MiMo sends text to Xiaomi. Its [privacy policy](https://privacy.mi.com/XiaomiMiMoPlatform/zh_CN/) says supplied text is not used for training without prior consent; this is **not a zero-retention guarantee**.

**Local word alignment (experimental, Windows x64).** This release includes [CozyAlign source and build instructions](../mimo-align/README.md) only. No prebuilt helper or models are included. Developers need to build the helper and a plugin that pins the matching package. Enable **Local MiMo word alignment** and choose **Current word** or **Sentence + current word**. The helper estimates boundaries after playback starts. The first clip or a language change can briefly show a passage before word highlights catch up.

Mandarin passages can contain occasional short initials, simple integers and numeric citations. Local pronunciation hints bridge these positions without changing the original note or speech request. Uncertain words keep sentence marks and the next matching word resumes highlighting. Substantial mixed-language content, complex numbers, formulas and unreliable matches still fall back to passage marks.

Estimates affect visuals, not loop boundaries. File verification can overlap preparation of the first clip. Alignment does not resynthesize, request transcription or save text/audio copies. Your existing audio cache preference still applies. The helper exits after 45 seconds idle or when the session stops.

### Edge TTS

1. Install [`edge-tts`](https://github.com/rany2/edge-tts) using `pipx install edge-tts`. If Python/pipx is not installed, follow the [detailed installation guide](reference.md#install-and-configure-microsoft-edge-online-voice).
2. Select **Microsoft Edge online voice**, enable **Allow Edge online processing**, and set **Edge TTS executable** to `edge-tts` or its full executable path.
3. Choose a voice and test a short selection.

The helper is third-party software, not bundled with the plugin. Speech is online, even though the helper runs locally. **The interface does not explicitly guarantee ZDR for these requests.**

### OpenRouter

**OpenRouter defaults.** Desktop and mobile both start with **Kokoro 82M** (`hexgrad/kokoro-82m`) and **Emma** (`bf_emma`, UK English). Updating the plugin keeps your saved model and voice. This preset does not turn on online speech.

**Strict endpoint filter.** Select OpenRouter, click **Refresh catalog** once, then enable **Strict endpoint filter**. The public catalog lasts only for this plugin run. Once it is an hour old, the next strict synthesis request triggers a recheck. There is no hourly background poll. Catalog checks send neither reading text nor API keys. Synthesis still sends the text you choose to read.

If the check fails or the model has no eligible endpoint explicitly listed without safety retention, synthesis stops without relaxing the filter. Refresh manually after a plugin reload or a failed refresh. If no route qualifies, choose another model.

Built-in choices include Qwen3 TTS (serena), Chatterbox, Voxtral 3.1, Inworld Flash and MAI-Voice 2.1. Also choose ZDR only for Google and other models in [account settings](https://openrouter.ai/settings/privacy), with content logging and sharing disabled. [ZDR requests depend on account policy](https://openrouter.ai/docs/guides/features/zdr); no training does not mean no retention.

1. Create an [OpenRouter API key](https://openrouter.ai/settings/keys), set a spending limit, and ensure the account has usable credit.
2. Choose **OpenRouter** under **Speech service**, store the key in **Obsidian SecretStorage**, and enable **Allow OpenRouter online processing**.
3. Choose a model and a compatible voice. Selecting **Custom voice ID** opens the advanced options and focuses **OpenRouter TTS voice**, not the model field. Test a short selection first.
4. Keep account-level logging and data sharing disabled for private content.

The plugin always requests ZDR and denies provider data collection; it does not relax these settings if a route is unavailable. Text still passes through OpenRouter and an eligible provider. Voices and prices differ by model.

**Pricing:** Settings show dated unit prices, estimates per 10,000 characters and official pricing links for selected ElevenLabs and MAI models. These are not live quotes. Repeat synthesis, fees and taxes can affect the final cost.

**ElevenLabs via OpenRouter:** choose Multilingual v2, Flash v2.5, Eleven v4 or v4 Turbo, with Sarah as the default and George, Daniel, Alice, Brian and Lily also available. Existing saved voice choices are preserved. Audio uses MP3 at normal synthesis speed; adjust playback speed in the player. ZDR and denial of data collection remain mandatory; an unavailable route fails without relaxing privacy. The [speech catalog](https://openrouter.ai/api/v1/models?output_modalities=speech) and [ZDR endpoint list](https://openrouter.ai/api/v1/endpoints/zdr) were checked on 2026-10-08. Prices and availability can change.

**Optional continuity:** these four models show an ElevenLabs advanced section with an experimental, default-off continuity toggle. It sends only neighboring sentences within the current reading range, up to 160 characters per side, through `provider.options.elevenlabs`; it never reads outside a selected range or uses request history. Other models hide the option and receive no context parameters, while the saved preference is retained. No cloud pronunciation dictionary or automatic performance tags are added. Source audio tags may affect delivery. Parameter support follows the [OpenRouter announcement](https://openrouter.ai/blog/announcements/elevenlabs-on-openrouter/); paid listening tests have not been performed, so improved sound is not guaranteed.

### OpenAI Realtime

**Already have OpenAI API credits?** Check which organization holds them in [API billing](https://platform.openai.com/settings/organization/billing/overview), then [create an API key](https://platform.openai.com/api-keys) for a project in that organization.

Eligible ChatGPT Pro and Business subscribers can [claim API credits](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions) and use them for Realtime. ChatGPT subscriptions and API usage are billed separately. You still need an API key, even if you're signed in to ChatGPT.

1. Set **Reading method** to **Online speech**, then choose **Other APIs (BYOK)** under **Speech service**.
2. Click `+` beside **API profile**. For **API type**, choose **OpenAI Realtime (experimental)**. The plugin fills in the official endpoint and `gpt-realtime-2.1-mini` model. Try the default `coral` voice first.
3. Under **API secret**, store and select your key in Obsidian's secret storage. Older versions without secret storage can use a one-line key file outside the vault.
4. Check that the destination is `api.openai.com`. Review the costs and privacy notice, turn on **Allow this configuration to process text**, then click **Test voice**.

The voice is AI-generated. The plugin sends text to OpenAI in segments and checks each returned transcript before playing the audio. Even a change in how a number or abbreviation is spoken can stop playback. This experimental integration hasn't been tested with a live OpenAI account. Verbatim playback and zero data retention aren't guaranteed. [Setup, costs and limitations](openai-realtime.md)

**Already using the Speech API?** OpenAI [plans to retire](https://developers.openai.com/api/docs/deprecations) `tts-1`, `tts-1-hd` and `gpt-4o-mini-tts` on January 6, 2027. The plugin does not migrate existing settings. Follow the steps above to switch API types. Changing the model name on `/v1/audio/speech` alone won't work. Third-party services set their own schedules.

### Local speech server

Already running a speech server such as Kokoro-FastAPI on this computer? Connect to it directly. You do not need an OpenAI account. The plugin does not install or start the server.

1. Under **Speech engine**, choose **Online speech → Other APIs (BYOK)**. Click `+` beside **API profile** and choose **Local server (OpenAI-compatible)** under **API type**.
2. Check the endpoint, model and voice against your server. The example uses `http://127.0.0.1:8880/v1/audio/speech`, `kokoro` and `af_bella`. The server must accept speech requests and return MP3, not just support chat.
3. Leave **API secret** empty unless your server requires its own key. Never use a cloud key here. Verify the server listening at that address, enable **Allow this configuration to process text** and click **Test voice**.

Only this profile accepts plain HTTP, and only for `localhost`, `127.0.0.1` or `[::1]`. The plugin rejects redirects, embedded credentials, query strings, fragments and nonlocal destinations. A local address does not identify the process listening there. Use a server you trust and check whether it logs or forwards text.

### Other speech APIs

Choose **Other APIs (BYOK)** under **Speech service**, add a profile, then choose **OpenAI-compatible**, **ElevenLabs** or **MiniMax**. To connect directly to OpenAI's newer API, follow the [Realtime steps](#openai-realtime) above.

Profiles keep their own model, voice ID and credential reference. OpenAI-compatible services must implement the speech endpoint, not just a chat API. Enter the full HTTPS speech URL. ElevenLabs uses its official endpoint. MiniMax offers international and mainland China endpoints, which require the matching account and key.

1. Enter the model and an available voice ID. The documentation button opens the provider's official API reference.
2. Choose an Obsidian SecretStorage secret, or a one-line key file outside the vault. Never paste a key into the address or model fields.
3. Review the endpoint and enable **Allow this configuration to process text**. The confirmation covers transmission, possible charges, training and retention risks. It is **not a ZDR or no-training certification** and does not enforce OpenRouter's ZDR routing policy.
4. Use **Test voice** to listen to the fixed sample before reading a document.

Changing the API type/address clears credential references; changing the model, voice or credential selection requires renewed consent. Revoking permission stops an active BYOK task. These three API types use MP3 for playback and export. Realtime uses WAV. Speed is adjusted locally. Online chunking and prefetch settings apply, with a configurable limit of 800 characters per part by default (200 for Realtime). Failed BYOK requests are **not automatically retried**. Google Cloud, AWS Polly, arbitrary request scripts, voice cloning and non-speech OpenAI-compatible APIs are not included.

API references: [OpenAI speech](https://developers.openai.com/api/docs/guides/text-to-speech), [ElevenLabs speech](https://elevenlabs.io/docs/api-reference/text-to-speech/convert), [MiniMax speech](https://platform.minimax.io/docs/api-reference/speech-t2a-http).

The authorization switch sits directly below profile selection, with the current permission status and destination. Expand **BYOK processing and billing risks** for this mode's notice, or use **View general privacy information** to open **Privacy and help**. The common disclosure there applies to every speech engine, not just BYOK. Default profile names follow the API type; manually named profiles keep their name and display the type alongside it.

### Term pronunciations

Select a term to correct its pronunciation, or add rules in settings, such as `AI = artificial intelligence`, one per line. Rules are case-sensitive literal matches (not regex), longest match first, without recursive replacement. Up to 100 rules are stored locally; each term is limited to 80 characters and each pronunciation to 120. Online engines receive the substituted speech text, not the rule list. Source documents and original reading positions are preserved; expanded requests are split to respect engine limits. These rules also apply to export. Rules take effect next session; edited rules do not change already-prepared audio.

## For stricter privacy or advanced setups

**Prefer no cloud text processing?** Use installed offline system voices for the easiest setup, or configure [local CosyVoice](local-cosyvoice-setup.md) for a dedicated local model. For CosyVoice, install and test the runtime and model, select **Local CosyVoice**, and set **CosyVoice script** to your compatible wrapper. Keep online consent switches off. The configured runtime and wrapper remain part of your trust boundary.

**Already using Azure?** Select **Microsoft Azure Speech**, configure your Speech resource's cloud and region, save its key in SecretStorage, and enable Azure online processing. See [Azure configuration](reference.md#configure-microsoft-azure-speech).

**Clearing audio and revoking permission are separate actions.** **Export and storage → Clear reusable device audio** removes the cross-session cache without stopping playback or deleting exports. To prevent further online synthesis, turn off the current service’s processing permission. Sent requests cannot be recalled. To remove the cached copies as well, turn off **Reuse audio on this device** separately.

Online speech, temporary audio, exported attachments and vault synchronization have different privacy boundaries. No service choice makes every part of the workflow automatically private. See [Privacy and disclosures](reference.md#privacy) for details.
