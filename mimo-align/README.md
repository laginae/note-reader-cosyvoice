# CozyAlign

Optional, experimental Windows x64 companion for MiMo playback. No listener, network client, command-line transcript or speech API credentials. The plugin supplies one bounded PCM clip and its normalized words over private pipes. Only numeric offsets return. No model loads when the plugin starts.

This is a local development build, not a public binary distribution. Models and DLLs are separate from the plugin repository. Use the matching verified build only. A missing or modified package leaves ordinary playback available.

## Build locally

Use .NET Framework 4.8 x64, the [sherpa-onnx 2.0.4](https://github.com/k2-fsa/sherpa-onnx/tree/v2.0.4) Windows x64 C API and the [English MFA v3.1.0 and Chinese AISHELL3 pinyin archives](https://github.com/k2-fsa/sherpa-onnx/releases/tag/fa-models). Check upstream file digests, model licenses and third-party notices before use. No test recordings are copied. Do not redistribute the runtime or models without separately reviewing their terms.

Run `node mimo-align/build.cjs <site-packages> <english-mfa-v3.1.0> <zh-aishell3-pinyin> <empty-output-path>` with a new output directory. Independently review the files and pin the printed manifest SHA-256 in `src/mimo-align-worker.js` before rebuilding the desktop plugin. Compiler output can differ between builds. The approved package lives in `%LOCALAPPDATA%\CozyCat\MiMoAlign\<first 16 hex digits of pin>`, outside the vault. A vault setting cannot specify an executable or select a different digest.

For an offline smoke test with installed Windows English and Mandarin voices, run `node mimo-align/verify.cjs <verified-helper-directory>` after pinning the manifest. Omit the directory to test the installed copy. The test uses fixed public text and a repeated 48 kHz clip longer than 45 seconds. It does not contact MiMo or read a vault.

## Limitations

The helper is not a speech recognizer. Word order, duration and energy checks can reject some bad matches but cannot prove the voice spoke every word. The host may use local Mandarin pronunciation hints for a small number of initials and integers. It hides the individual word cue there and keeps the real timing for surrounding prose. It never changes the MiMo request or controls playback. Disable the setting to stop alignment. After the helper exits, its dedicated installation folder can be removed independently of the plugin.
