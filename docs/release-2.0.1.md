# Cozy Read Aloud 2.0.1

- Fix a BYOK consent dialog that could reopen and lose permission immediately after confirmation. If your earlier confirmation did not stick, review and confirm the profile once after updating.
- Connect an OpenAI-compatible **local speech server** on the same computer. Go to **Speech engine → Online speech → Other APIs (BYOK)**, add a profile and select **Local server (OpenAI-compatible)**. No OpenAI account is required. [Setup guide](https://github.com/laginae/note-reader-cosyvoice/blob/2.0.1/README.md#local-speech-server)
- This opt-in profile accepts HTTP only on localhost, 127.0.0.1 or [::1]. It uses an isolated connection, checks the destination and consent before sending, and refuses redirects. Remote profiles still require HTTPS. Leave the key blank unless your trusted local service needs a dedicated one. Check whether it stores or forwards text.
- Fix the keyless setup status and the platform assumption in the Linux settings test. Existing engine choices are preserved.

Thanks to [@anishgoyal1108](https://github.com/anishgoyal1108) for both contributions in [PR #2](https://github.com/laginae/note-reader-cosyvoice/pull/2). The changes were adapted separately for 2.0.1. Testing used a local mock speech service, not a bundled model or a live Kokoro-FastAPI deployment.

## 中文

- 修复 BYOK 授权确认后再次弹窗、授权丢失的问题。若之前授权没有保存，更新后请核对配置并重新确认一次。
- 支持连接这台电脑上运行的 OpenAI 兼容语音服务，无需 OpenAI 账号。在「语音引擎 → 在线语音 → 其他接口（BYOK）」添加配置，选择 **Local server (OpenAI-compatible)**。[配置说明](https://github.com/laginae/note-reader-cosyvoice/blob/2.0.1/README.zh-CN.md#本机语音服务)
- 本机接口须主动授权，仅接受 localhost、127.0.0.1 或 [::1] 上的 HTTP 地址。发送前会核对目标与授权，连接独立且不跟随重定向。远程接口仍要求 HTTPS。密钥通常留空，如需填写只用本机服务专用密钥。请确认本机服务是否会记录或转发文字。
- 修正免密钥配置的状态提示和 Linux 设置测试中的平台假设，保留现有引擎选择。

感谢 [@anishgoyal1108](https://github.com/anishgoyal1108) 在 [PR #2](https://github.com/laginae/note-reader-cosyvoice/pull/2) 中贡献两项修改。本版分别适配了这两项提交，使用本机模拟语音服务测试，未内置模型或使用真实的 Kokoro-FastAPI 部署验收。
