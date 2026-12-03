---
name: media-gen-run
description: Run image, video, music or TTS generation on CN chat sites via config and site packages. Use when the user asks 生图 生视频 音乐 TTS or one-prompt-multi-site media runs. Do not use for Q&A or map calibration.
---

# media-gen-run

本仓专用：按 `config + 站点包` 在真实浏览器标签页跑媒体生成，产物落 `output.dir`。  
**状态**：流程、config、站点包已定；本仓专用媒体执行器尚未接入，当前由宿主浏览器手按本流程执行，未产出文件不得报成功。  
**不做**官方站 iframe；展示页只读已落盘文件。**根目录**：`multi-ai-workbench/`。

## 开跑前（固定顺序）

```text
1. 合并 config：media-run.yaml ← media-run.local.yaml（深合并）
2. 解析 output.dir（按优先级）；mkdir -p dir 与 inbox
3. 对每个 site × kind：读 sites/<site>/site.yaml 的 gen_*
4. 按 config.flow 执行；xpath/css 只从 map 取
5. collect：download_attr → download_css→inbox → result_src
6. 写 manifest（若 write_manifest）
```

`open_skill.map_key` 随 kind：`image→gen_image` / `video→gen_video` / `music→gen_music` / `tts→gen_tts`。

## 单站流程

`new_chat` → `open_skill` → `fill_prompt` → `send` → `wait_result` → `collect` → manifest。

- `new_chat_before_each=true` 时必须先新建对话。
- `fill_prompt` 对 Slate / TipTap 走真实编辑器 API，不用纯 DOM 赋值。
- 登录墙 / 验证码 → `failed` + `auth_stop`，停手交人。

## 固定 kind（禁止混用）

| kind | map key | 含义 |
|------|---------|------|
| image | `gen_image` | 生图 |
| video | `gen_video` | 生视频 |
| music | `gen_music` | 音乐 / BGM |
| tts | `gen_tts` | 朗读 / 语音合成 |

音乐 ≠ TTS；录音转写 ≠ TTS。

## 分工

| 谁 | 改什么 |
|----|--------|
| 本 Skill | config、跑生成、落盘、manifest |
| `site-map-collect` | 站点包控件与 result/download 选择器 |
| `site-doctor` | 失败诊断与地图修复 |
| 用户改落点 | 只改 `config/media-run.yaml` 或 `*.local.yaml` 的 `output.dir` |

## HAND 与看板

- 先 `bash scripts/scan-browser-hand.sh`，只用输出指定的那一只手；`INSTALL_BSK=false` 时不装。
- 看板：`cd web && npm i && npm run dev` → `http://127.0.0.1:8799`，只读 `output.dir`；页面不负责 xpath。

## 资料

| 路径 | 用途 |
|------|------|
| `references/config-and-output.md` | config 分层、落盘优先级、layout、manifest |
| `references/media-runbook.md` | collect 策略、失败处理、验收 |
| `templates/media-run.config.example.yaml` | config 模板 |
| `docs/2026-12-02-可视化工作台决策.md` | 工作台与单站语言边界 |

## Must / Don't

**Must**：先读合并后的 config；落盘守优先级；xpath 只来自站点包；先 `new_chat`；音乐 / TTS 分 key。  
**Don't**：iframe 嵌官方站；抓包 URL 入库；把转写当 TTS；未点名改站点包；提交 artifacts 二进制。
