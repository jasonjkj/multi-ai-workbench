---
name: site-doctor
description: Diagnose a failed site run from failure.json and repair site packages. Use when a selector misses, streaming stalls, or the user asks 修复站点包 or 叫医生. Do not use for login walls, captchas, or site outages.
---

# site-doctor

AI 医生：只在执行器报错后介入，修地图，不替站点答题。正常提问走 `site-ask`；重标定细节走 `site-map-collect`。

**状态**：分诊与权限已定；`failure.json` 由 `site-ask` 执行器产出（已接入）。

## 分诊

| error_class | 判定 | 动作 |
|-------------|------|------|
| `selector_miss` | 地图漂移 | 本 Skill 修 map |
| `stream_stuck` | 流式结束不可判 | 补 `streaming` / `stop` 判据后重放 |
| `answer_empty` | 取到空节点 | 查截图与 DOM，修 `assistant_message` |
| `login_wall` | 登录失效 | 停手交人重新登录，医生不动 |
| `captcha` / 风控 | 验证码 / 环境异常 | 停手交人，禁止尝试绕过 |
| `site_down` | 站点 5xx / 超时 | 只报告，不改 map |

## 修复流程

```text
读 failure.json（run_id / site / step / selector / screenshot / dom / map_version）
→ 复现一次（同一站，先 new_chat）
→ 判因：地图漂移 / 等待判据缺失 / 登录或风控
→ 只改 sites/<site>/site.yaml：选择器、等待、result/download
→ map_version +1，旧版保留（site.yaml.bak-<日期>）
→ 按 sites/<site>/smoke.md 跑 3 条（含 new_chat）
→ 全过才重放原问题一次；不过回滚旧 site.yaml 并报告
```

## 权限边界

- 可写：`sites/<site>/site.yaml`、`artifacts/doctor/<run_id>/`
- 不可写：`config/` 全局 prompt、执行器代码、Cookie、`.env`
- 禁止：绕验证码、抓包转接口、伪装指纹、改用户账号行为

## 限额

- 同一 run 最多重放 1 次。
- 同站同 `error_class` 连续 2 次失败 → 停手交人，不再自动尝试。
- 修复后仍失败：记录台账，不反复试。

## 交付

中文短报告：错在哪一步、根因、改了哪个 key、`map_version` 新旧值、冒烟 3 次结果、是否重放成功。证据放 `artifacts/doctor/<run_id>/`。

## 资料

`skills/site-map-collect/SKILL.md`（重标定）、`skills/site-ask/SKILL.md`（输出契约与错误分类）、`sites/<site_id>/site.yaml`、`sites/<site_id>/smoke.md`。
