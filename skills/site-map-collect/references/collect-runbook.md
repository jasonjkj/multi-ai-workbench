# 标定 runbook

## 1. HAND 判定（先跑脚本）

```bash
bash scripts/scan-browser-hand.sh
# 只看末尾：HAND=… / INSTALL_BSK=… / RECOMMEND=…
```

- 按序：workbuddy → bsk → cursor-browser → browser-use → none。
- `INSTALL_BSK=false` 为默认；仅 `HAND=none` 且用户明确说「安装 bsk」才装。
- 选定一只手后只用那一只，禁止多套手抢焦点。
- 详情见 `docs/2026-12-02-BrowserSkill使用层引入.md` §2.0。

## 2. 截图辅助更新

1. 打开 `sites/<site_id>/site.yaml` 与 `entry_url`；按 `auth` 登录，遇墙停手。
2. 截图对照固定 key，确认控件实际存在。
3. DOM 核对后写 css/xpath；必要时记 `fallback_coords`（带 viewport）。
4. 回写 YAML，`map_version` +1，旧版保留（`.bak-<日期>`）。
5. 真点 `verify`：如 new_chat 后 URL 变新会话、send 后用户气泡出现。
6. 跑一次冒烟（含 `new_chat` 与一次真实提问），再勾 `checklist`。

## 3. new_chat 上下文纪律

- 新任务、换话题、冒烟开始：先 `new_chat`，再 `input` → `send`。
- 未新建就提问视为流程错误，先新建再问。
- `new_chat` 的 verify 判据：进入空白会话或 URL 变为新 chat id。

## 4. 验收

- [ ] 产物路径均在本仓
- [ ] `presence: required` 有 css/xpath 或合法 `send_by: enter`
- [ ] coords 必有 viewport
- [ ] 更新项已 verify，冒烟通过
- [ ] 无 Cookie、账号、截图入库
