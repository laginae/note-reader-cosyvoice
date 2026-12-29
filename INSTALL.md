# Installation

## Install From GitHub Release

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/laginae/note-reader-cosyvoice/releases/latest).
2. Create the following folder in your vault and place those three files inside it:

```text
<your-vault>/.obsidian/plugins/note-reader-cosyvoice
```

3. In Obsidian, open `Settings -> Community plugins`.
4. Turn off Restricted mode if required.
5. Enable `CozyCat Read Aloud`.
6. Run `Open voice reader controls` from the command palette, or click the ribbon icon.

## Read Local HTML

Enable [HTML Reader](https://github.com/nuthrash/obsidian-html-plugin), then open a vault-local `.html` or `.htm` file. In Voice Reader, use `Read file`, `Read selection`, or `Read from selection`. Selection actions require an accessible HTML Reader frame and highlighted body text. `Export audio` supports the whole file, selected text, or the remaining text, with confirmation before synthesis. HTML exports save an attachment; direct insertion is limited to Markdown notes.

The reader parses static body text locally without executing scripts or loading resources. HTML Reader's own display/resource behavior is separate. Do not weaken its security settings for reading. MHT/MHTML archives are not supported. External web pages use Obsidian's built-in Web viewer instead of HTML Reader. See the bilingual README for limits and privacy details.

## Toolbar Shortcuts

With the toolbar or one of its buttons focused, press **Space** to pause/resume and **Left/Right Arrow** to seek backward/forward five seconds. Clicking a playback control or the toolbar background focuses it. Markdown reading mode also accepts these keys in its original reading pane while the toolbar is open; live preview and editing mode do not intercept typing in the note. Inputs, sliders and menus keep their normal keyboard behavior. Hover the corresponding buttons to see shortcut hints.

## Choose Speech Engine

Open `Settings -> CozyCat Read Aloud` and choose `Speech engine`.

For direct OpenAI accounts, **Custom speech API (BYOK) -> OpenAI Realtime (experimental)** uses a separate protocol with explicit new authorization and WAV output. It is not a model-ID-only migration from the deprecated Speech models. Read the [setup and validation limits](docs/openai-realtime.md) before enabling; real OpenAI account validation is still pending.

- New installations start with system speech; existing users keep their configured engine. `Local CosyVoice` remains available with your configured PowerShell wrapper.
- `System local speech (Windows/macOS)` uses installed Windows SAPI or macOS `say` voices without an API key, automatic downloads or cloud fallback. Select a detected voice, or keep the installed system default; refresh after downloading more voices. The settings page includes optional platform-specific download steps and official help links. Narrator natural voices and Siri-only voices may not be exposed to these interfaces. Synthesis and exported WAV use normal pace; adjust playback rate in the reader panel. See the bilingual README for privacy boundaries and macOS testing limitations.
- `Microsoft Edge online voice` calls the configured `edge-tts` command-line tool and sends text to Microsoft Edge TTS after explicit consent. Its default voice is UK English female `en-GB-SoniaNeural`.
- `Microsoft Azure Speech` sends text by HTTPS to your selected Azure Speech cloud and region after separate explicit consent. Its default voice is UK English female `en-GB-SoniaNeural`.
- `OpenRouter TTS` sends text to OpenRouter and an eligible upstream TTS provider after separate explicit consent. Its default model is Fish Audio S2.1 Pro with a UK English female voice. Kokoro 82M is also available as a lower-cost model with 12 curated Chinese, US English, and UK English voice presets. Existing saved voice choices are preserved.

On Obsidian 1.11.4 or later, Azure and OpenRouter use Obsidian SecretStorage by default. The plugin stores only the selected secret identifier in `data.json`, not the key value. An external one-line key file outside every vault remains available for older Obsidian versions and existing configurations. Obsidian documents SecretStorage as vault-specific local secret storage, not as a guaranteed operating-system keychain integration. See the [official SecretStorage guide](https://docs.obsidian.md/plugins/guides/secret-storage).

## Configure Local CosyVoice

Open `Settings -> CozyCat Read Aloud` and set `CosyVoice script` if your wrapper is not at:

```text
%LOCALAPPDATA%\note-reader-cosyvoice\cosyvoice-wrapper.ps1
```

The wrapper must accept:

```powershell
-InputPath <text-file> -OutputPath <wav-file> -Speed <number>
```

Use `Restore defaults` on the plugin settings page to reset all plugin settings to their default values and save them immediately.

`Restore defaults` clears the script path. Set `CosyVoice script` again before reading.

Use `Math reading language` to choose `English`, `Chinese`, or `Skip math` for short LaTeX formulas. Long formulas are skipped in all modes.

For a local CosyVoice setup guide and PowerShell wrapper examples, see `docs/local-cosyvoice-setup.md` in the source repository.

## Configure Microsoft Edge Online Voice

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

In the plugin settings, enable `Allow Edge online processing`, set `Edge TTS executable` to the command name or its absolute path, and choose a voice preset or custom voice ID. The default voice is:

```text
en-GB-SoniaNeural
```

If Obsidian cannot find `edge-tts`, enter its absolute executable path and fully restart Obsidian. Do not depend on an unrelated application's private virtual environment unless you intentionally trust and maintain it.

Use **edge-tts 7.3.1 or newer** and check the exact configured executable with `--version`. Updating this plugin does not update the helper. Upgrade a pipx installation with `pipx upgrade edge-tts`, or use `py -m pip install --upgrade edge-tts` in the Python environment that owns it. Upstream [7.3.0 added a newer connection protocol](https://github.com/rany2/edge-tts/releases/tag/7.3.0); [7.3.1 fixed server-date parsing](https://github.com/rany2/edge-tts/releases/tag/7.3.1).

For `HTTP 403` / `WSServerHandshakeError`, an outdated helper is one possible cause, not a diagnosis of every rejection. Restart Obsidian after updating and test a non-sensitive sentence. If synthesis still fails, check the system clock and network/proxy settings or use another engine; do not disable certificate verification. Voice-list success alone does not prove synthesis works. Remove private text, local paths and request URLs/tokens before sharing errors. See the [detailed troubleshooting guide](docs/reference.md#edge-tts-version-checks-and-http-403).

Privacy note: Edge mode sends each text chunk to Microsoft Edge TTS. Use `Local CosyVoice` for private or sensitive notes.

## Configure Microsoft Azure Speech

Create a Speech resource in Azure public cloud or Azure China operated by 21Vianet. Prefer the default `Obsidian SecretStorage` option and create or select a secret containing the subscription key. If you select the external key-file fallback, use a plain-text file outside every Obsidian vault, for example:

```text
%LOCALAPPDATA%\note-reader-cosyvoice\azure-speech-key.txt
```

Do not sync, commit, or share that file. In the plugin settings:

1. Select `Microsoft Azure Speech`.
2. Enable `Allow Azure online processing`.
3. Select the cloud that owns the Speech resource.
4. Enter the Speech resource region.
5. Select/create the Azure key secret, or enter the absolute path when using the external key-file fallback.
6. Select a common voice preset or enter a custom Azure voice ID.

The selectable presets include Mandarin Chinese female and male voices, Cantonese, Taiwanese Mandarin, common US English voices (`Jenny`, `Guy`, and `Aria`), and common UK English voices (`Sonia` and `Ryan`). Availability depends on the selected Azure region. The endpoint is derived from the selected cloud and validated region rather than accepting a free-form URL. See the official [Azure text-to-speech REST API](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-text-to-speech), [voice list](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support), [sovereign cloud endpoints](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/sovereign-clouds), and [privacy documentation](https://learn.microsoft.com/en-us/azure/ai-foundry/responsible-ai/speech-service/text-to-speech/data-privacy-security).

## Configure OpenRouter TTS

Create a dedicated key in [OpenRouter API Keys](https://openrouter.ai/settings/keys). Set a low spending limit and an expiration date where appropriate. Prefer the default `Obsidian SecretStorage` option and create or select a secret containing the key. If you select the external key-file fallback, use a plain-text file outside every Obsidian vault, for example:

```text
%LOCALAPPDATA%\note-reader-cosyvoice\openrouter-api-key.txt
```

Do not sync, commit, or share that file. In the plugin settings:

1. Select `OpenRouter TTS`.
2. Enable `Allow OpenRouter online processing`.
3. Select/create the OpenRouter key secret, or enter the absolute path when using the external key-file fallback.
4. Select a built-in ZDR-compatible model and one of its voices, or enter custom IDs.
5. Keep account-level input/output logging and input/output data sharing disabled.

The consent switch permits online transmission; it does not permit non-ZDR routing. Voice menus follow the selected model because voice IDs are not interchangeable. Fish S2.1 Pro defaults to a UK English female voice and includes curated Chinese, US English, and UK English male and female options. Kokoro defaults to UK English female `bf_emma` and also offers US and UK English male presets. MAI-Voice-2 and MAI-Voice-2 Flash default to US English female `Harper`, using the ID listed by OpenRouter. MAI-Voice-2.1 Flash offers UK English female `Emily` by default. Gemini defaults to `Sulafat`, listed as female by Google's Cloud TTS catalog. Additional Microsoft US English and Mandarin voices are compatibility presets; OpenRouter may omit them from `supported_voices`, and endpoint availability can change. Switching models chooses that model's default; existing saved choices are otherwise preserved.

The key value is never saved in the plugin's `data.json`. Every request enforces `provider.zdr: true` and `provider.data_collection: "deny"`; synthesis fails if no eligible endpoint satisfies those restrictions. Model and voice availability changes over time, so check the live [`speech + ZDR` model API](https://openrouter.ai/api/v1/models?output_modalities=speech&zdr=true) when a preset stops working. See the official [OpenRouter TTS documentation](https://openrouter.ai/docs/guides/overview/multimodal/tts), [data collection documentation](https://openrouter.ai/docs/guides/privacy/data-collection), and [Zero Data Retention documentation](https://openrouter.ai/docs/guides/features/zdr).

Temporary gateway, rate-limit, and network failures are retried up to three total attempts with short bounded delays. Credential, model, voice, privacy-policy, and malformed-request errors are not retried. A final `HTTP 502` means OpenRouter or its upstream provider remained unavailable after those attempts; it does not normally indicate an unsupported character. Short LaTeX absolute-value notation such as `$|Y_{k,h}|$` is converted to spoken text before transmission.

For Edge, Azure, and OpenRouter, `Online chunk limits` defaults to `200,400,800` for both notes and PDFs. `Online synthesis prefetch` defaults to `1`, so the next chunk may be prepared while the current chunk is playing. Prefetch remains capped at one future chunk; set it to `0` for strict on-demand synthesis.

`Remember reading position` is disabled by default. Enable it to add a `Resume file` action and command for the current note or PDF. Only bounded resume metadata and a text anchor of up to 180 characters are saved; use `Clear saved reading positions` to remove them.

## Temporary Data

Temporary text and audio are stored under the operating system temporary directory rather than inside the vault. Keep `Clean temporary audio` enabled to remove plaintext immediately after synthesis, remove session files after reading, and clear stale plugin-owned files at startup. If every export segment is synthesized but merge or attachment finalization fails, the audio segments are kept for `Retry merge only`; that retry makes no TTS request. A successful retry, `Clear temporary data`, or plugin unload while cleanup is enabled removes them. `Diagnostic logging` is off by default.

## Usage

- Select text and click `Read selection` to read only the selected text.
- Select a start point and click `Read from selection` to read from that selection start to the end of the active note.
- Click `Read file` to read the active Markdown note, text-based PDF, local HTML, or a loaded HTTP/HTTPS page in the built-in Web viewer (0.5.0).
- Use `Export audio` with either a Markdown note or text-based PDF, then choose the entire document, selected text only, or from the selection to the end. Settings can place the result in Obsidian's attachment folder, beside the source file, or in a custom vault folder. A mandatory confirmation shows the exact readable character count, planned synthesis segments, scope, and save path before synthesis; bounded retries can increase the actual online attempt count. Local mode exports WAV and online modes export MP3. `Export & insert audio` is available for Markdown notes only; PDF export saves an attachment without modifying the PDF.
- PDF text is extracted locally and progressively through Obsidian's built-in PDF.js. Playback can start once the first speech chunk is ready while later pages continue parsing. Common two-column pages use coordinate-aware left-column-then-right-column ordering. Scanned or image-only PDFs require OCR first.
- Use `Resume file` after enabling `Remember reading position` to continue the active note or PDF from its saved anchor.
- Use `Pause`, `Resume`, and `Stop` from the right-side control panel.
- Use the playback-speed controls to change the current and subsequent audio without resynthesis or extra API requests. Synthesis speed is a separate setting for new requests.
- When the control panel is focused, Space pauses or resumes reading. Repeated Left Arrow or Right Arrow presses seek backward or forward in 5-second steps.
- Use the triangle buttons beside the progress bar to jump to the previous or next text chunk.
- The main progress bar navigates logical segments. The quieter current-segment slider adjusts playback within that segment. Five-second seeking can cross available segments.
- Web viewer supports whole-article, selected-text and from-selection reading/export, including its Reader view. Extraction starts only on an explicit action, does not crawl links or read cookies/forms/browser storage, and does not save web reading history. Website browsing still uses the network; online TTS requires its existing consent. Only loaded visible text is included. Web export is attachment-only and the same-folder setting uses the vault root.

## Troubleshooting

If reading fails, first check the Obsidian notice and the selected engine's configuration. For a PDF, confirm that it contains selectable text, is not password-protected, and is not damaged. Optional diagnostic logging records only bounded failure metadata in the plugin's operating-system temporary directory; it does not record note or PDF text or process output.

For `Local CosyVoice`, also verify the local service:

```text
http://127.0.0.1:8765/health
```

For `Microsoft Edge online voice`, run `edge-tts --help` in PowerShell to confirm the command is installed and visible to Obsidian.

For `Microsoft Azure Speech`, verify the selected cloud, region, selected SecretStorage entry or external key-file path, resource status, quota, and voice ID.

For `OpenRouter TTS`, verify the selected SecretStorage entry or external key-file path, account balance, model, and voice. `HTTP 401` means authentication failed, `HTTP 402` means payment, credit, or spending-limit failure, `HTTP 403` means access or privacy routing was forbidden, and `HTTP 429` means a rate or request-quota limit. An error about no eligible endpoint means that the selected model currently has no provider satisfying the enforced privacy routing policy. A `502`, `524`, or `529` response is treated as a temporary upstream failure and retried within the bounded policy.

The first synthesis after starting the local model may take longer than later reads.
