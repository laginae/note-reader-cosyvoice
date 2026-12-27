# Cozy Read Aloud 2.6.0

- Choose the **full-body orange cat** in floating control options. Size: 48, 64 or 80 px; motion: off, gentle or lively. Optional dragging stays in the current view. The cat can rest after 30 seconds paused. Existing icons remain available. Reduced motion is respected.
- Prose parentheses now use natural pauses by default. Preview the effect or choose to keep punctuation or omit asides. Omission can drop important qualifications. Formula settings remain separate.
- Five additional [OpenRouter speech presets](https://openrouter.ai/api/v1/models?output_modalities=speech): Qwen3 TTS 1.7B, Chatterbox Multilingual, Voxtral Mini TTS 3.1, Inworld TTS-2 Flash and MAI-Voice 2.1. Each returned decodable audio on a short public test. This is not a long-form quality assessment.
- Manually refresh the public catalog without sending a credential or reading text. Strict filtering requires a refresh within the last hour, restricts providers to listed endpoints without safety retention and fails if none qualify. ZDR requests can still depend on [account policy](https://openrouter.ai/docs/guides/features/zdr); choose ZDR only for both groups and disable content logging and sharing. This is not a guarantee against legal exceptions.
- [OpenAI legacy speech](https://developers.openai.com/api/docs/guides/text-to-speech) reaches its scheduled shutdown on January 6, 2027. No automatic profile or permission migration.

## 中文

- “更多悬浮按钮选项”新增全身小橘猫，支持三档大小、动画强度、拖动及暂停 30 秒后休息。默认保留原图标，拖动默认关闭。
- “正文括号读法”可选自然停顿、保留原标点、跳过括号及内容，并可在本机预览。跳过内容可能漏掉重要条件，数学结构仍由公式选项处理。
- 新增五款 OpenRouter 预设，可手动刷新公开模型与音色目录。严格筛选只使用近一小时目录中明确标为不含安全留存的端点，无可用路由则停止。刷新不传正文或密钥。请同时在 [OpenRouter 隐私设置](https://openrouter.ai/settings/privacy) 对 Google 和其他模型都选择 ZDR only，并关闭输入输出日志和数据共享。不用于训练不等于零留存。
- 保留已有模型、音色及授权。旧版 OpenAI 官方语音到公告停用日后不再发送，需另建 Realtime 配置。
