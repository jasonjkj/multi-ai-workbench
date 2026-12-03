# 媒体执行 runbook

## 控件来源

- 每个 site × kind 读 `sites/<site>/site.yaml` 的 `gen_*`；入口、等待、结果控件都从站点包取。
- `open_skill.map_key`：`image→gen_image` / `video→gen_video` / `music→gen_music` / `tts→gen_tts`。
- 千问等站生图入口在「更多」里，按 map 的 `how_to_find` 走，不临场猜。

## collect 策略

按 map 的 prefer 顺序：

1. `download_attr`：读结果节点的下载链接 / data 属性
2. `download_css` → inbox：点下载控件，等文件落到 inbox，再挪到 `output.dir`
3. `result_src`：直接取结果图 / 媒体 src 落盘

- 下载后校验文件存在且非空；失败记 `failed` 与短原因。
- 不把临时 inbox 文件提交进仓库。

## 失败处理

| 现象 | 处理 |
|------|------|
| 登录墙 | `failed` + `auth_stop`，停手交人 |
| 验证码 / 风控 | 停手交人，不绕 |
| 结果控件超时 | 记 `failed`，可重试 1 次；仍失败转 `site-doctor` |
| 下载文件为空 | 记 `failed`，保留截图与节点信息 |

## 验收

- [ ] 改 `output.dir` 后文件出现在新根目录下的 layout 路径
- [ ] manifest 含 prompt / 各站 status / 相对路径
- [ ] 无 Cookie、账号写入仓内跟踪文件
