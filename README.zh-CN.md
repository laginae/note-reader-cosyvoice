<img src="docs/images/cozy-cat.png" alt="CozyCat Read Aloud：戴着耳机、抱着书本的小猫" width="88" align="right">

# CozyCat Read Aloud

**在 Obsidian 里听笔记和 PDF，边听边看原文。**

选中一段文字就能听，也可以从迷你目录里挑一节开始，跟着高亮往下读。除了笔记和 PDF，还能听 HTML 文件、网页和已保存的 Copilot 对话，或把朗读内容导出为音频。

[快速开始](#快速开始) · [选择音色](#先选一种适合你的语音方式) · [OpenAI Realtime](#openai-realtime) · [使用指南](docs/guide.zh-CN.md) · [安全与隐私](#安全与隐私)

**语言：** [English](README.md) | 简体中文 | [Deutsch](docs/i18n/README.de.md) | [Français](docs/i18n/README.fr.md) | [Русский](docs/i18n/README.ru.md) | [한국어](docs/i18n/README.ko.md) | [日本語](docs/i18n/README.ja.md) | [Español](docs/i18n/README.es.md) | [Italiano](docs/i18n/README.it.md) | [Português](docs/i18n/README.pt.md)

[3.3.3](docs/releases/3.3.3.md) · 改进 Edge TTS 启动、Markdown 高亮和设置搜索。[全部更新日志](CHANGELOG.md)

## 只听选中的一段

打开朗读工具栏，选中一段文字，在播放键旁选择**仅选中文字**，再点播放。

![展开朗读范围菜单，选择仅选中文字。开始播放后，选中的段落变为黄色高亮。](docs/images/cozycat-selection.gif)

[原版 18 秒视频](docs/media/toolbar-quick-start.mp4) · [早期有声演示](docs/media/cozy-quick-tour.mp4)

## 在迷你目录里切换章节

右键点击标题，选择**只朗读本节**或**从本节朗读**。不用打开顶部播放栏，也可以在目录里暂停或继续。

![在透明迷你目录里右键朗读本节，暂停与继续，双击切换章节，最后取消固定并收起目录。](docs/images/cozycat-mini-outline.gif)

单击标题只跳转。要像动图中那样双击切换朗读章节，请在「迷你目录 → 更多目录选项」中开启「双击标题开始朗读」。右下角的小猫是可选的悬浮播放器。

[完整一分钟演示](docs/media/mini-outline-demo.mp4) · [静态预览](docs/media/mini-outline-demo-poster.png) · [演示说明](docs/media/README.md)

其他起读方式：[Editing Toolbar 动图](#editing-toolbar-动图) · [鼠标右键菜单动图](#鼠标右键菜单动图)。

## 快速开始

1. **安装插件。** 在 Obsidian 桌面版的「设置 → 第三方插件 → 浏览」中搜索并启用 [CozyCat Read Aloud](https://community.obsidian.md/plugins/note-reader-cosyvoice)。
2. **试听一句。** 已有 OpenAI API 额度，可以试试 [OpenAI Realtime](#openai-realtime)。不想申请密钥也没关系，Windows 和 macOS 新安装默认使用系统语音，在「语音引擎」中点**测试朗读**即可。Linux 需先配置一种可用的引擎。
3. **听一段或听全文。** 打开笔记或能选中文字的 PDF，点击标题栏的朗读图标。听全文直接点**播放**。只听一段，先选中文字，在播放键旁选**仅选中文字**，再点**播放**。选区失效时会提示重选，不会改读全文。

再次点击标题栏的朗读图标可以收起工具栏，声音不会停。也可以在迷你目录里右键点击标题，直接从该节开始听。两种方式都不需要额外安装工具栏插件。

新安装会尽量跟随 Obsidian 的界面语言。升级保留已有语言、引擎和授权。[手动安装](INSTALL.md)

## 按你的习惯听读

- **按章节听。** 迷你目录可以固定在正文旁边，用来找章节、暂停和继续；也可以随时收起，不需要安装 Floating TOC。
- **跟着原文听。** 在笔记、文本型 PDF、HTML 和网页中高亮正在朗读的内容；需要时开启自动跟随。在笔记、PDF 和本地 HTML 中，还可通过大纲定位章节。部分音色还支持[实验性逐词高亮](docs/guide.zh-CN.md#逐词高亮)，无法可靠定位时仍按句段标记。
- **把回答听下来。** 从**已保存的 Copilot 对话**中选择最新回复、最近回复或一轮问答；不是实时自动朗读流式聊天。
- **听论文时少一些打断。** 默认的日常朗读适合听正文。想核对公式或表格列名，切换到「阅读内容 → 学术精读」。也可简化短公式、跳过复杂公式或长表格，并处理编号引用、PDF 页眉页脚与脚注。
- **保存音频继续听。** 核对范围与目标位置后，导出全文、选中内容或剩余文字；可用音频格式取决于引擎。
- **练习跟读。** 在[跟读模式](docs/guide.zh-CN.md#跟读模式)里重复本句或一段选区，每遍之间留出开口跟读的时间。

**文档条件：** 普通 PDF 朗读使用可选中文字。扫描 PDF 和 PNG/JPEG/WebP 图片中的文字可通过可选的[本机 OCR 助手](docs/local-ocr.zh-CN.md)识别，在预览中校对后朗读；识别模型仅在需要时加载，目前不支持 OCR 原图高亮。本地 HTML 的原页面控制需要 **HTML Reader**，外部网页使用 Obsidian **Web viewer**。高亮和推断大纲依赖文档结构；可靠时间信息不足时按分段高亮，不保证逐句跟随。

**OCR 平台：** 当前提供并验证 Windows x64 包。macOS/Linux 源码移植理论上可行，但本项目尚未测试，需有经验的用户自行构建和验证；问题反馈与隐私注意事项见[平台说明](docs/local-ocr.zh-CN.md#macos--linux未验证的自行构建)。

## 先选一种适合你的语音方式

| 想怎么听 | 语音方式 | 开始前需要准备 |
| --- | --- | --- |
| 不用 API 密钥，直接在电脑上听 | [系统语音](docs/guide.zh-CN.md#系统语音) | Windows 或 macOS 上已安装的兼容音色 |
| 使用已有的 OpenAI API 额度 | [OpenAI Realtime（实验性）](#openai-realtime) | 有可用额度和模型权限的 OpenAI API 密钥 |
| 试试中文或英文音色 | [小米 MiMo](docs/guide.zh-CN.md#小米-mimo) | 普通 MiMo API 密钥 |
| 不申请密钥，使用在线音色 | [Edge TTS](docs/guide.zh-CN.md#edge-tts) | 第三方 `edge-tts` 程序 |
| 比较不同服务商的音色 | [OpenRouter TTS](docs/guide.zh-CN.md#openrouter) | OpenRouter 密钥和额度；只使用符合零数据留存（ZDR）要求的路由 |
| 自己在本地运行语音模型 | [本地 CosyVoice](docs/local-cosyvoice-setup.md) | 运行环境、模型和包装脚本 |
| 使用已有的微软云资源 | [Azure Speech](docs/reference.zh-CN.md#microsoft-azure-speech-模式) | Speech 资源、区域和密钥 |
| 连接已在这台电脑上运行的语音服务 | [本机语音服务](docs/guide.zh-CN.md#本机语音服务) | 兼容 OpenAI 语音合成接口并返回 MP3，密钥可选 |
| 使用其他语音接口 | [其他接口（BYOK）](docs/guide.zh-CN.md#其他语音-api) | 兼容的语音合成服务、模型、音色和密钥 |

### OpenAI Realtime

这项实验性功能需要 OpenAI API 密钥、模型权限和可用额度。建议先试听一小段，再朗读长文。[配置步骤、费用与限制](docs/guide.zh-CN.md#openai-realtime)

## 更多朗读入口

[播放与快捷键](docs/guide.zh-CN.md#操作与朗读) · [迷你目录设置](docs/guide.zh-CN.md#迷你目录与悬浮播放控制) · [配置右键菜单](docs/guide.zh-CN.md#右键菜单与悬浮工具栏)

### 悬浮播放按钮演示

<details>
<summary>展开演示</summary>

**不打开主播放栏，也能控制收听。** 悬停显示停止和可选的前后 5 秒按钮，直接暂停或继续；移开鼠标后只留一个小按钮。

[![悬停展开悬浮播放器，暂停、后退与前进五秒、继续，移出收起附加按钮，最后停止](docs/images/floating-controls-demo.gif)](docs/media/floating-controls-demo.mp4)

[观看 33 秒操作演示（无声 MP4）](docs/media/floating-controls-demo.mp4) · [静态预览](docs/media/floating-controls-demo-poster.png) · [录制说明](docs/media/README.md#floating-playback-demo)

在“**播放与界面 > 朗读快捷入口 > 悬浮播放控制**”中开启主开关，再展开“**更多悬浮按钮选项**”，开启“**显示前后 5 秒按钮**”即可使用演示中的组合。主开关与前后 5 秒功能默认关闭，附加的停止按钮默认开启。演示从已经开始的朗读会话录起，使用公开示例和本地系统语音；这些按钮不会开始新的朗读。

</details>

<details>
<summary>可选的小橘猫外观</summary>

**小橘猫悬浮播放按钮。** 在「朗读快捷入口」打开「悬浮播放控制」，展开「更多悬浮按钮选项」，把「悬浮播放按钮样式」设为「小橘猫 · 静态」或「小橘猫 · 动态」。播放时闭眼，暂停时睁眼。动态版的耳机会轻轻律动，系统开启减少动态效果时保持静止。默认仍是标准图标。

**全身小橘猫。** 展开“更多悬浮按钮选项”，选择“全身小橘猫”。可选 48、64 或 80 像素及关闭、轻柔或活泼动画。拖动默认关闭，只在当前视图内移动；暂停 30 秒后可趴下休息。静态、动态头像仍可用。

<img src="docs/images/full-cat-demo.gif" width="336" alt="浅色和深色背景下，小橘猫听书时轻摇尾巴，暂停后睁眼，再趴在书上休息">

左侧为浅色背景，右侧为深色背景并显示播放按钮。演示缩短了等待时间；开启休息动画后，实际暂停 30 秒才会趴下。


</details>

### Editing Toolbar 动图

<details>
<summary>展开演示</summary>

选中一段文字，再点击扬声器图标即可朗读选区。演示需启用可选的 **Editing Toolbar** 插件及其选区悬浮布局，并在 CozyCat Read Aloud 中开启“悬浮工具栏朗读图标”。

![选中文字，点击 Editing Toolbar 扬声器图标，开始朗读并高亮原文](docs/images/editing-toolbar-demo.gif)

</details>

### 鼠标右键菜单动图

<details>
<summary>展开演示</summary>

选中文字后右键选择“朗读选中内容”；也可以放置光标，右键选择“从此处开始朗读”至文档末尾。此演示使用 Markdown 实时预览，**无需 Editing Toolbar**。

![展开右键菜单朗读选中内容，再从光标位置开始朗读](docs/images/context-menu-demo.gif)

两段均为公开示例文字和本地系统语音的真实操作录制，动图无声。菜单展开后保留停顿，淡黄色提示标记点击位置。[录制说明](docs/media/README.md#selection-and-context-menu-demos)。

</details>

<details>
<summary>播放器和设置截图</summary>

以下为使用当前插件界面代码和公开示例文字制作的展示图，密钥选择为空；实际外观会随 Obsidian 主题变化。

![朗读控制面板](docs/images/reader-controls.zh-CN.png)

**语音配置：** 引擎选择、在线授权与 MiMo 默认音色。

![语音引擎设置](docs/images/settings-engine.zh-CN.png)

**阅读偏好：** 在学术阅读中展开“实际读法预览”，即可对照简单函数、区间和表格的读法。只在本机生成固定示例文字，不读取笔记或调用语音服务。

![学术阅读的本地读法预览](docs/images/settings-reading.zh-CN.png)

![语音配置页，使用公开示例且未选择凭据](docs/images/settings-full.zh-CN.png)


</details>

## 安全与隐私

希望正文留在电脑上时，请使用已安装的离线音色或可信的本地模型。在线语音会把文字发送给所选服务商，预取可能提前发送尚未听到的文字并产生费用。插件不通过开发者服务器中转正文，不内置遥测。本地辅助程序以你的权限运行，音频、导出文件和历史记录可能包含私人内容。[存储、授权与本地权限](docs/reference.zh-CN.md#安全与隐私)

## 详细参考

[语音配置](docs/guide.zh-CN.md#语音配置与操作) · [学术阅读](docs/reference.zh-CN.md#学术阅读) · [PDF 与书签](docs/reference.zh-CN.md#pdf-朗读) · [音频导出](docs/reference.zh-CN.md#音频导出) · [使用方式](docs/reference.zh-CN.md#使用方式) · [开发与构建](docs/reference.zh-CN.md#开发与构建) · [MIT 许可证](LICENSE)

## 反馈

遇到问题或有建议，请提交 [GitHub Issue](https://github.com/laginae/note-reader-cosyvoice/issues)。截图和日志中请移除笔记正文、API 密钥与私人路径。
