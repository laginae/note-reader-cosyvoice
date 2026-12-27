# Cozy Read Aloud 2.6.2

- Updated HTML parsing to htmlparser2 12.0.0 with domutils 4.1.2. Excessively deep or large HTML trees are rejected during parsing, including hidden sections.
- Improved mini outline focus, hover and touch behavior. The floating player now keeps the same hit area as the full-body cat on touch screens.
- Local speech helpers inherit fewer environment variables. Temporary files have randomized names and cache cleanup skips linked directories.
- **Local CosyVoice:** use a trusted absolute path to a local `.ps1` wrapper. Windows execution policy now applies. The bundled example still supports `COSYVOICE_TTS_URL`. Custom wrappers relying on other environment variables may need adjustments.
- **Edge TTS:** use the default `edge-tts` with an absolute PATH entry or select the full path to `edge-tts` (`edge-tts.exe` on Windows). Relative paths and network share paths are not accepted.
- No settings migration. Desktop speech, export and optional OCR still need local file access or subprocesses.

## 中文

- HTML 解析依赖升级至 htmlparser2 12.0.0 和 domutils 4.1.2。解析时即限制节点总数和嵌套深度，隐藏内容也计入限制。
- 改进迷你目录的键盘焦点、悬停和触屏操作。触屏上全身小橘猫的定位框与显示尺寸保持一致。
- 缩小本地语音程序可继承的环境变量范围。临时文件采用随机化名称，清理缓存时跳过链接目录。
- **本地 CosyVoice**：请使用可信的本机 `.ps1` 脚本绝对路径。插件遵循 Windows 脚本执行策略。示例脚本仍支持 `COSYVOICE_TTS_URL`；依赖其他环境变量的自定义脚本可能需要调整。
- **Edge TTS**：保留默认值 `edge-tts` 时，请确保 PATH 中包含安装目录的绝对路径；也可直接填写 `edge-tts` 的完整路径（Windows 下为 `edge-tts.exe`）。不接受相对路径或网络共享路径。
- 不迁移现有设置。桌面语音、导出和可选 OCR 仍需访问本地文件或启动辅助程序。
