# 地图 schema 与硬约束

## 固定 controls key（禁止自创）

| 档 | key |
|----|-----|
| P0 | `new_chat`（必标、必用）、`input`、`send`、`assistant_message`、`streaming`、`stop` |
| P1 | `model_trigger`、`model_option`、`think_mode`、`web_search`、`attach`、`sidebar_toggle`、`login` |
| P2 | `mode_chat`、`mode_work`、`voice_input`、`project_picker`、`skill_picker` |
| P2 媒体 | `gen_image`、`gen_video`、`gen_music`、`gen_tts`、`regenerate`、`copy_reply` |

- 音乐 ≠ TTS；录音转写 ≠ TTS。
- 媒体执行与产物收取见 `skills/media-gen-run/SKILL.md`；本表只标入口与下载控件。

## 定位优先级

`testid` / `css` → `xpath` → `role` + `name` → `fallback_coords`

- `fallback_coords` 必须带 `viewport`。
- 截图只辅助定位，落表尽量写 DOM。
- 优先文案 / 语义选择器，少用易变的 hash class。

## presence 与 verify

- 必需控件写 `presence: required`，且必须有可用 css/xpath，或合法的 `send_by: enter`。
- 每个 required 控件都要有 `verify` 判据；未真点验证不得勾 `checklist`。

## auth 与隐私

- `auth.mode` 取 `reuse_browser` / `manual_login` / `cookie_file`。
- `cookie_file` 时 YAML 只写 `cookie_file_env`（如 `DOUBAO_COOKIE_FILE`），真实路径只放 `.env` 或环境变量。
- 禁止入库：Cookie 正文、账号、昵称、手机号、Token、截图文件。

## Must / Don't

**Must**：只改本仓 `sites/<site_id>/site.yaml` 与 `templates/`；key 写死；先 `new_chat`；验证码停手；隐私走环境变量。  
**Don't**：在旧会话直接开新任务；YAML 写 Cookie 或账号；抓包入库；自创 key；未验证勾 checklist。
