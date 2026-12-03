---
name: multi-site-image
description: 多站生图编排：用户说“都出图 / 选三个站出图 / 豆包和千问各来一张”时使用。按站点包 capabilities.gen_image 串行 fan-out，逐站收集图片并汇总。不用于单站问答、视频/音乐编排、标定或修复。
---

# multi-site-image

总控 Skill：只做选站、串行出图、收集与汇总。单站媒体流程见 `skills/media-gen-run` 与对应 `sites/<id>/SKILL.md`。

**状态**：站点包已带生图控件与兜底链；本仓专用媒体执行器尚未接入，当前由宿主浏览器手按流程执行。没有浏览器手就停手报告，不伪造图片。

## 选站

1. **显式点名**：「豆包和千问出图」→ 只跑这两个；站存在但 `capabilities.gen_image=false` 时报告并跳过，不用别的站替补。
2. **都出**：「都出 / 全部站」→ `maw sites --capability image --json` 全跑。
3. **选三个**：用户点名三个就按点名；只给数量不给名字时先让用户确认，不擅自替选。
4. 每次开跑前先把「站、kind、prompt、落盘目录」列出来给用户看一眼。

当前具备生图能力的包以命令输出为准；开跑前逐站检查前置：

```bash
maw sites --capability image --json
maw preflight --site doubao --json
```

## 执行

- 串行跑（本机一个 Chrome），每站先 `new_chat`，再按该站 `SKILL.md` 的媒体流程走。
- 同一个 prompt 发全部站；用户给了各站不同说法时才分别改。
- 产物落 `artifacts/media/<run_id>/<site>/`，manifest 记 `prompt / site / kind / status / path`。

## 图片兜底链（每站固定顺序）

1. 结果节点的下载属性 / 原图 src（优先原图）；
2. `download_css` 触发下载，文件从 inbox 移到产物目录；
3. **截图兜底**：下载被拦或 src 为 blob 时，对结果节点截图，状态记 `screenshot_fallback`；
4. 以上都失败 → `failed` + 原因；不得把问答文本、占位图、别站图片算作产物。

## 汇总

表格列：`site / status / files / notes`。`status` 只取 `success` / `screenshot_fallback` / `failed`。

- 部分站失败不阻塞其余站；最后统一报告。
- 同一站同一错误最多重放 1 次；登录墙、验证码立即停手交人。
- `browser_unavailable` 时整批停止。

## 失败处理

| 情况 | 动作 |
|------|------|
| 入口找不到 | `selector_miss` → `site-doctor` |
| 结果超时 | 记 `failed`，可重放 1 次 |
| 下载被拦 | 截图兜底并标注 |
| 登录墙 / 验证码 | 停手交人，不绕 |
| 无扫码 / 无浏览器手 | 整批停手，报告缺口 |

## 资料

| 路径 | 用途 |
|------|------|
| `skills/media-gen-run/SKILL.md` | 单站媒体流程、config、manifest |
| `sites/<site_id>/site.yaml` | `gen_image` 入口 / 结果 / 下载控件 |
| `sites/<site_id>/SKILL.md` | 站点包操作卡 |
| `skills/site-doctor/SKILL.md` | 失败修复 |

## 不做

- 不并发抢同一个浏览器。
- 不伪造图片文件，不把截图兜底说成原图。
- 不在无生图能力的站硬跑。
- 不做视频 / 音乐 / TTS 的跨站编排（另开能力 Skill）。
