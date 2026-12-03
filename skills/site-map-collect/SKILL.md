---
name: site-map-collect
description: >-
  Collect or refresh site maps (YAML css/xpath/coords) for CN chat sites 豆包 Kimi
  千问 DeepSeek 元宝 文心. Use when 收集站点地图, 新建对话/new_chat 上下文隔离, 截图辅助更新
  map, HAND/是否安装 bsk. new_chat is mandatory before unrelated prompts. Default
  INSTALL_BSK=false if an existing browser hand works. No cookies/PII in YAML.
---

# site-map-collect

本仓专用。固化国内免翻墙 AI 聊天站的 **站点地图**。Key 写死。  
登录优先本机会话；若用 Cookie，路径只放环境变量（`.env`），禁止写入 YAML。允许截图辅助找控件（截图勿入库）。

**根目录**：本 Skill 所在仓 `multi-ai-workbench/`（不要写到 `~/.cursor/skills` 或其它仓）。

## HAND 选择（AI 必读 · 默认不装 bsk）

先跑本仓扫描，读着重三行：

```bash
bash scripts/scan-browser-hand.sh
# 着重：HAND=…  INSTALL_BSK=…  RECOMMEND=…
```

```text
INSTALL_BSK = false   # 默认；以脚本输出为准，不要臆测去装
按序（与脚本一致）：workbuddy → bsk → cursor-browser → browser-use → none
none 时仅当用户说「安装 bsk」才 INSTALL_BSK=true
向用户报告脚本三行着重结果
详情：docs/2026-12-02-BrowserSkill使用层引入.md §2.0
```

## 资料（均在本仓）

| 路径 | 用途 |
|------|------|
| `skills/site-map-collect/SKILL.md` | 本文件 |
| `templates/site-map.example.yaml` | 单站表模板 |
| `templates/sites-catalog.yaml` | 收集哪些站 |
| `maps/<site_id>.yaml` | 标定结果 |
| `.env.example` → 本地 `.env` | Cookie；落盘次选 `MEDIA_GEN_DOWNLOAD_DIR` |
| `config/media-run.yaml` (+ `*.local.yaml`) | 跑任务：prompt/sites/**output.dir**/flow；xpath 不进这里 |
| `skills/media-gen-run/SKILL.md` | 读 config + maps 执行；产物落 `output.dir` |
| `artifacts/` | 默认产物根（gitignore）；可用 config 改到任意目录 |

## 固定 controls key（禁止自创）

| 档 | key |
|----|-----|
| P0 | **`new_chat`（必标、必用）** `input` `send` `assistant_message` `streaming` `stop` |
| P1 | `model_trigger` `model_option` `think_mode` **`web_search`（联网/搜索）** `attach` `sidebar_toggle` `login` |
| P2 | `mode_chat` `mode_work` `voice_input` `project_picker` `skill_picker` |
| P2 媒体 | **`gen_image`** **`gen_video`** **`gen_music`** **`gen_tts`**（音乐≠TTS；录音转写≠TTS） `regenerate` `copy_reply` |

媒体执行 / 产物收取见同仓 `skills/media-gen-run/SKILL.md`（本夹只标入口与下载控件）。

## 新建对话 = 上下文纪律（硬）

- **`new_chat` 是一等能力**，不是可选项：用来清空脏上下文，避免旧对话污染新问题。  
- **每次新任务 / 换话题 / 冒烟开始**：先点 `new_chat`，再 `input` → `send`。  
- 收集地图时：`new_chat` 必须 `presence: required` 且有可用 css/xpath，checklist 必须勾。  
- Apply 时：未新建就提问 → 视为流程错误，先新建再问。

## 定位优先级

`testid`/`css` → `xpath` → `role`+`name` → `fallback_coords`（须带 `viewport`）

截图只辅助定位，落表尽量写 DOM。

## AI 截图辅助更新

1. 打开 `maps/<site_id>.yaml` + `entry_url`（按 `auth` 登录/停手）  
2. 截图 → 对照固定 key  
3. DOM 核对写成 css/xpath；可选记 coords  
4. 回写 YAML，抬 `map_version`  
5. 真点 `verify` 后再勾 `checklist`  
6. 中文短交付；未冒烟说清楚  

## 登录 / 隐私

- `reuse_browser` | `manual_login` | `cookie_file`  
- `cookie_file` 时 YAML 只写 `cookie_file_env`（如 `DOUBAO_COOKIE_FILE`），**真实路径在环境变量 / `.env`**  
- 禁止入库：Cookie 正文、账号、昵称、手机号、Token、截图文件  

## Must / Don't

**Must**：只改本仓 `maps/` / `templates/`；key 写死；**先 `new_chat` 再提问**；验证码停手；隐私走环境变量。  
**Don't**：在旧会话里直接开新任务；YAML 写 Cookie/账号昵称；抓包入库；自创 key；未验证勾 checklist。  


抓包否决理由见 `docs/2026-12-02-site-map-动机与目的.md` §4.1。  
使用层见引入文档 §2.0 判定卡；**有 HAND 就不装 bsk**。本夹只标表。

## 验收

- [ ] 产物路径均在本仓  
- [ ] `presence: required` 有 css/xpath 或合法 `send_by: enter`  
- [ ] coords 必有 viewport；更新项已 verify  
