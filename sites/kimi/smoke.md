# Kimi · 验收 3 条

前置：本机浏览器可进 Kimi（登录可选）；每次操作先 `new_chat`。

## 1 问答

- 做：`maw ask --site kimi --prompt "1+1 等于几？只回答数字" --json`
- 过：`status=ok`，`answer` 含 `2`，无 `login_wall` / `captcha`。
- 记：`answer_path`。

## 2 会话隔离

- 做：先问「记住暗号：蓝鲸」；再 `new_chat` 后问「刚才的暗号是什么？」。
- 过：第二次回复不出现「蓝鲸」，说明新会话生效。
- 不过：`new_chat` 选择器漂移，转 `site-doctor`。

## 3 能力负例

- 做：确认 `site.yaml` 中 `controls.gen_image.presence=absent`、`capabilities.gen_image=false`；`maw sites --capability image` 结果不含 `kimi`。
- 过：本站不尝试生图，不把问答回复当图片产物。
- 不过：能力卡与 `site.yaml` 不一致，修包后重跑。
