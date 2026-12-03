# config 分层与落盘

## 分层

| 层 | 路径 | 管什么 |
|----|------|--------|
| 跑任务 | `config/media-run.yaml` | 全局 `prompt`、sites、kinds、`output.dir`、flow |
| 单站说法 | `sites_override.<site>` | `language` / `prompt_wrap`（`{{prompt}}`）；勿写 xpath |
| 本机覆盖 | `config/media-run.local.yaml`（gitignore） | 绝对路径落盘等 |
| 控件标定 | `sites/<site_id>/site.yaml` | css / xpath / result_css；勿写文案偏好 |
| 密钥 | `.env` | Cookie；config 无 `output.dir` 时用 `MEDIA_GEN_DOWNLOAD_DIR` |

- 单站语言：只改 `sites_override` 该站，其它站仍用裸 `run.prompt`（见决策文档 §7）。
- 模板：`templates/media-run.config.example.yaml`。
- 禁止把 Cookie / 账号写进 config 或站点包。

## 落盘优先级（高 → 低）

1. 当条对话口头指定路径
2. `config/media-run.local.yaml` → `output.dir`
3. `config/media-run.yaml` → `output.dir`
4. `output.dir_env`（默认读 `.env` 的 `MEDIA_GEN_DOWNLOAD_DIR`）
5. 默认 `<仓根>/artifacts`

最终文件：`{output.dir}/{output.layout}`；默认 layout：`{run_id}/{site_id}/{kind}_{nn}{ext}`。

## manifest

- 开启 `write_manifest` 时，每个 run 写一个 `manifest.yaml`。
- 至少含：`run_id`、`prompt`、各站 `status`、产物相对路径、时间。
- 文件名与 layout 相对 `output.dir`，不写仓库绝对路径。
