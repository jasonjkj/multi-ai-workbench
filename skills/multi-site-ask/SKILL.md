---
name: multi-site-ask
description: 多站问答编排：用户点名多个国内 AI 站、说“都问一下 / 选三个问 / 比一下”时使用。按站点包 capabilities.ask 串行 fan-out，汇总各站原文。不用于单站提问（直接用 site-<id> 包），不用于生图、标定或失败修复。
---

# multi-site-ask

总控 Skill：只做选站、串行执行、汇总，不替站点答题。单站问题走 `skills/site-ask` 或对应 `sites/<id>/SKILL.md`。

## 选站

1. **显式点名**：用户说「问豆包和千问」→ 只跑这两个；站不存在或 `capabilities.ask=false` 时直接报缺口，不替换。
2. **全部**：用户说「都问 / 全部站」→ `maw sites --capability ask --json` 列出的站全跑。
3. **选几个**：用户说「选三个」但没点名 → 先给候选并让用户确认，不擅自替选；点名了就按点名。
4. **不按问题内容自动选站**；不做“哪个模型更聪明”的判断。

顺序：用户点名顺序优先；全量时按 `maw sites` 输出顺序，串行跑（本机一个浏览器）。

## 执行

开跑前逐站做前置检查；某站 `ok=false` 就先按 `next` 修，不要带病跑：

```bash
maw preflight --site doubao --json
maw sites --capability ask --json
maw ask --sites doubao,kimi --prompt "同一个问题" --json
```

- 一次调用带全部站；执行器内串行，逐站产出 `run_id` 与 `answer_path`。
- 单站失败不拖垮整批：其余站继续；最后按站汇总。
- 同一站同一 `error_class` 最多重放 1 次；再失败停手。

## 汇总

表格列：`site / status / duration / answer_path / 一句话摘录`。答案以执行器原文为准，不改写、不合并成一段。

用户明确要「对比」时，按主题并列各站原文并标注出处；用户没要就不做主观胜负结论。

## 失败处理

| 情况 | 动作 |
|------|------|
| `login_wall` / `captcha`（单站） | 该站停手交人，其余站可继续；不绕 |
| `selector_miss` / `stream_stuck` / `answer_empty` | 记失败，转 `site-doctor`；不换站替答 |
| `browser_unavailable` | 整批停手，先修浏览器手 |
| `site_down` | 只报告，不反复试 |

## 资料

| 路径 | 用途 |
|------|------|
| `sites/<site_id>/site.yaml` | 控件与流程 |
| `sites/<site_id>/SKILL.md` | 站点包操作卡 |
| `skills/site-ask/SKILL.md` | 单站执行与输出契约 |
| `skills/site-doctor/SKILL.md` | 失败修复 |

## 不做

- 不做内容级自动选站。
- 不伪造未返回的答案，不把 A 站答案算到 B 站。
- 不并发抢同一个浏览器会话。
