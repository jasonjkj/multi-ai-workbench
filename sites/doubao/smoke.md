# 豆包 · 验收 3 条

前置：本机浏览器已登录豆包（或确认可匿名提问）；执行器或宿主浏览器可用；每次操作先 `new_chat`。

## 1 问答

- 做：`maw ask --site doubao --prompt "1+1 等于几？只回答数字" --json`
- 过：`status=ok`，`answer` 含 `2`，无 `login_wall` / `captcha`。
- 记：`answer_path`。

## 2 会话隔离

- 做：先问「记住暗号：蓝鲸」；再 `new_chat` 后问「刚才的暗号是什么？」。
- 过：第二次回复不出现「蓝鲸」，说明新会话生效。
- 不过：`new_chat` 选择器漂移，转 `site-doctor`。

## 3 生图

- 做：`new_chat` → 生图入口 → prompt「画一只橘猫，白色背景，简笔画」→ 等结果 → 收集。
- 过：产物文件存在且非空；若下载被拦，截图兜底并记录 `screenshot_fallback`。
- 不过：入口找不到记 `selector_miss` 转 `site-doctor`；登录墙 / 验证码立即停手交人。
