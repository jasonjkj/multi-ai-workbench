---
name: media-gen-run
description: >-
  Run image/video/music/TTS generation on CN chat sites via maps/*.yaml. Use when
  生图/生视频/音乐生成/TTS, 一问多站媒体, artifacts 产物, config/media-run 落盘路径.
  Music≠TTS. No iframe of vendor sites. new_chat before unrelated runs.
---

# media-gen-run

本仓专用。按 **config + maps** 在真实浏览器标签页跑媒体生成，收取产物到用户指定目录。  
**不做**官方站 iframe；展示页（若有）只读已落盘文件。

**根目录**：`multi-ai-workbench/`。

## 可视化工作台

决策：`docs/2026-12-02-可视化工作台决策.md`。  
本机预览（读 `output.dir` 瀑布流）：

```bash
cd web && npm i && npm run dev
# 打开 http://127.0.0.1:8799 （读 output.dir 瀑布流；零构建）
```

页面**不**负责 xpath；发起 run 二期再接本 Skill。

## 配置分层（动态）

| 层 | 路径 | 管什么 |
|----|------|--------|
| 跑任务 | `config/media-run.yaml` | 全局 `prompt`、sites、kinds、**output.dir**、flow |
| 单站说法 | `sites_override.<site>` | `language` / `prompt_wrap`（`{{prompt}}`）；**勿写 xpath** |
| 本机覆盖 | `config/media-run.local.yaml`（gitignore） | 绝对路径落盘等 |
| 控件标定 | `maps/<site_id>.yaml` | css / xpath / result_css；**勿写文案偏好** |
| 密钥 | `.env` | Cookie；config 无 `output.dir` 时用 `MEDIA_GEN_DOWNLOAD_DIR` |

单站语言：只改 `sites_override` 该站，其它站仍用裸 `run.prompt`（见决策文档 §7）。

模板：`templates/media-run.config.example.yaml`。  
**禁止**把 Cookie/账号写进 config 或 maps。

### 落盘优先级（高 → 低）

1. 当条对话口头指定路径  
2. `config/media-run.local.yaml` → `output.dir`  
3. `config/media-run.yaml` → `output.dir`  
4. `output.dir_env`（默认读 `.env` 的 `MEDIA_GEN_DOWNLOAD_DIR`）  
5. 默认 `<仓根>/artifacts`

最终文件：`{output.dir}/{output.layout}`  
默认 layout：`{run_id}/{site_id}/{kind}_{nn}{ext}`

### AI 开跑前必读

```text
1. 合并 config：media-run.yaml ← media-run.local.yaml（深合并）
2. 解析 output.dir（按优先级）；mkdir -p dir 与 inbox
3. 对每个 site × kind：读 maps/<site>.yaml 对应 gen_*
4. 按 config.flow 逐步执行；xpath/css 只从 map 取
5. collect：prefer download_attr → download_css→inbox→挪走 → result_src
6. 写 manifest（若 write_manifest）
```

`open_skill.map_key` 随 kind：`image→gen_image` / `video→gen_video` / `music→gen_music` / `tts→gen_tts`。

## 与 collect 的分工

| 谁 | 改什么 |
|----|--------|
| `site-map-collect` | `maps/` 控件与 result/download 选择器 |
| **本 Skill** | 读 config、跑生成、落盘、manifest；点名站点才改 map |
| 用户改落点 | 只改 `config/media-run.yaml` 或 `*.local.yaml` 的 `output.dir` |

## HAND

先 `bash scripts/scan-browser-hand.sh`，尊重 `HAND` / `INSTALL_BSK`。

## 固定媒体 kind（禁止混用）

| kind | map key | 含义 |
|------|---------|------|
| image | `gen_image` | 生图 |
| video | `gen_video` | 生视频 |
| music | `gen_music` | 音乐 / BGM（不是说话） |
| tts | `gen_tts` | 朗读 / 语音合成（不是音乐、不是转写） |

## 单站流程（与 config.flow 对齐）

1. `new_chat`（`new_chat_before_each` 为 true 时硬纪律）  
2. `open_skill` → map 的 `gen_*`（含 how_to_find，如千问先「更多」）  
3. `fill_prompt` → `input`（Slate/TipTap 走真实编辑器 API）  
4. `send`  
5. `wait_result` → `result_css` / 超时  
6. `collect` → 按 prefer 落盘到 `output.dir`  
7. 更新该站 manifest  

失败：`failed` + 短原因；登录墙/验证码 → auth_stop。

## Must / Don't

**Must**：先读合并后的 config 再跑；落盘遵守优先级；xpath 只来自 maps；先 new_chat；音乐/TTS 分 key。  
**Don't**：iframe 嵌官方站；抓包下 URL 入库；把转写当 TTS；未点名改 map；提交 artifacts 二进制；把绝对路径提交进已跟踪的 yaml（用 local）。

## 验收

- [ ] 改 `output.dir` 后文件出现在新根目录下的 layout 路径  
- [ ] manifest 含 prompt / 各站 status / 相对（或相对 output.dir 的）路径  
- [ ] 无 Cookie、账号写入仓内跟踪文件  
