# multi-ai-workbench (maw)

本机多站 AI 工作台：一条命令在豆包 / Kimi / 千问 / DeepSeek / 元宝 / 文心的**真实网页**里机械提问并取回答案，产物落本地；看板只读展示答案、媒体与失败工单。

- 执行层：`scripts/ask.mjs` 按 `sites/<site>/site.yaml` 在浏览器里 `new_chat → input → send → wait → extract`，执行期 0 LLM 调用。
- 运行时不塞进 Skill：安装包（`scripts/`、`sites/`、`web/`…）与运行时（默认 `~/.multi-ai-workbench`）分离，由 `scripts/lib/paths.mjs` 统一解析。
- 失败可分诊：执行器写 `failure.json`，`maw failure <run_id>` 生成工单交给 `site-doctor`。

## 使用须知与免责声明

- 本项目为个人工具，与豆包、Kimi、千问、DeepSeek、元宝、文心及各站点运营方无关联，相关名称与商标归各自所有者。
- 仅限个人学习与效率用途。自动化访问第三方平台可能违反其服务条款，使用者需自行评估并承担风险；请勿用于批量抓取、商业采集或损害平台正常经营的行为。
- 工具不逆向私有接口、不绕过登录墙与验证码，遇到登录或验证即停手交人。
- 运行时不收集、不上传数据，问答与媒体产物只落本地。
- 站点页面随时可能改版，`sites/<site>/site.yaml` 会失效，需按 `site-doctor` 流程重新校准。

## 能力现状（先看这里）

| 能力 | 状态 | 入口 |
|------|------|------|
| 单站 / 多站问答 | ✅ 机械执行器可用 | `maw ask --site ...` / `--sites ...` |
| 失败分诊 | ✅ 工单可用 | `maw failure <run_id>` + `site-doctor` Skill |
| 媒体生成（生图 / 视频 / 音乐 / TTS） | ⚠️ **机械执行器尚未接入** | 仅 `media-gen-run` / `multi-site-image` Skill 流程，由宿主 Agent + 浏览器手按流程执行 |
| 看板 | ✅ 只读 | `maw web`：展示已落盘的问答 / 媒体 / 工单，不发起 run |

**媒体为什么还没做成机械执行器**：按计划先做 Phase 1「单站问答」并把失败契约固化（`failure.json → maw failure → site-doctor`）；媒体每站还多出 `open_skill → 结果节点 → 下载/原图提取 → 截图兜底` 等分支，且规则是「未产出文件不得报成功」，复杂度和风险都高于问答，所以排在问答之后。当前**没有 `maw media` 命令**，执行器里也没有写死的站点分支；生图能力以 `maw sites --capability image` 和 `maw preflight` 的站点包标定为准。

## 前置条件

1. Node ≥ 18，npm 可用（当前验证：Node 23 / npm 11）。
2. 已安装 `browser-use`（`browser-harness`），并能以 `browser-use --doctor` 看到 **daemon alive**。
3. Chrome 已打开并**登录**目标站点。
4. 在 Chrome 打开 `chrome://inspect/#remote-debugging`，勾选 *Allow remote debugging for this browser instance* 并点击 **Allow**。
   - `preflight` / `bootstrap` 报「没有活动的浏览器连接」时，就是这一步没做。

## 快速开始

```bash
# 1) 安装依赖 + 环境检查 + 初始化运行时
./bin/maw bootstrap

# 2) 单站提问（最稳的是豆包）
./bin/maw ask --site doubao --prompt "1+1 等于几？只回答数字"

# 3) 打开看板
./bin/maw web            # http://127.0.0.1:8799
```

首次运行可先只看计划、不落盘：

```bash
./bin/maw bootstrap --check
```

## 命令

| 命令 | 作用 |
|------|------|
| `maw bootstrap [--check] [--force] [--home <dir>]` | 检查 Node / npm / browser-use / Chrome / 连接；初始化运行时（复制 `sites/`、`config/`、`.env`，写 `maw.yaml`）。`.env` 已存在时永不覆盖。 |
| `maw ask --site <id> --prompt "..." [--json]` | 单站问答。失败写 `failure.json`，退出码 `0` 成功 / `2` 可修 / `3` 需人工。 |
| `maw ask --sites doubao,kimi --prompt "..." [--json]` | 多站串行问答（结果各自落 `artifacts/asks/<run_id>/`）。 |
| `maw preflight --site <id> [--json]` | 单站前置检查：站点包、browser-use、Chrome、连接、登录要求。 |
| `maw failure <run_id> [--json]` | 打印失败工单：`error_class` / `step` / `selector` / 截图 / DOM / 修复建议。 |
| `maw sites [--capability ask\|image\|video\|music\|tts] [--json]` | 列出站点包与能力。 |
| `maw web` | 看板（媒体瀑布流 + 问答/工单历史），只读，无需构建；**不发起 run，也不做媒体生成**。 |
| `maw paths [--json]` | 输出安装包 / 运行时路径。 |

也可用 `npm run web` 或 `node scripts/ask.mjs ...` 直接调用。

## 运行时目录与三种模式

`paths.mjs` 的解析顺序（唯一规则）：

1. 显式 `MAW_HOME` → 用它。
2. 否则 `~/.multi-ai-workbench/maw.yaml` 存在 → 用它（已安装）。
3. 否则 → 仓库根（开发模式）。

```text
安装包（仓库）                     运行时（默认 ~/.multi-ai-workbench）
scripts/  sites/  templates/      sites/      站点包（医生会改）
web/  config/  docs/  bin/maw     config/     用户设置
                                  artifacts/  答案与媒体产物
                                  logs/
                                  maw.yaml    已安装标记
```

- 在仓库里直接跑 = 开发模式，读写仓库内的 `sites/ config/ artifacts/`。
- 跑一次 `maw bootstrap`（无 `MAW_HOME`）会安装到 `~/.multi-ai-workbench`，之后的命令默认用它。
- 想隔离测试：`MAW_HOME=/tmp/maw-test ./bin/maw bootstrap`，再带同样的 `MAW_HOME` 跑 `ask/web`。

### 环境变量

`.env` 由代码自动加载（运行时 `.env` 优先，仓库根 `.env` 兜底），已被 gitignore，禁止提交。见 `.env.example`：

| 变量 | 说明 |
|------|------|
| `MAW_HOME` | 覆盖运行时根（建议用 shell 环境变量，便于切换）。 |
| `SITE_MAP_COOKIE_FILE` / `<SITE>_COOKIE_FILE` | Cookie 文件绝对路径（分站覆盖优先）。 |
| `MEDIA_GEN_DOWNLOAD_DIR` | 仅当 `config/media-run.yaml` 未写 `output.dir` 时作为媒体落盘目录。 |
| `WORKBENCH_PORT` | 看板端口，默认 `8799`。 |

## 失败与医生

```bash
./bin/maw ask --site doubao --prompt "..."   # 失败 → 打印 failure 路径
./bin/maw failure 20261203-143423-doubao-01  # 生成分诊摘要
```

- `selector_miss` / `stream_stuck` / `answer_empty` / `input_failed` → 交 `site-doctor` 修 `sites/<site>/site.yaml`，冒烟后重放 1 次。
- `login_wall` / `captcha` / `site_down` / `browser_unavailable` → 停手交人，不自动重试、不绕过。

## 目录速览

```text
bin/maw                 唯一入口
scripts/ask.mjs         问答执行器
scripts/failure.mjs     医生工单
scripts/bootstrap.mjs   环境检查 + 初始化运行时
scripts/preflight.mjs   单站前置检查
scripts/lib/paths.mjs   运行时路径解析
scripts/lib/browser-hand.*  调 browser-use 的唯一封装
sites/<site>/           site.yaml + SKILL.md + smoke.md（整包可复制）
skills/                 site-ask / site-doctor / site-map-collect / media-gen-run …
web/                    零构建看板
docs/                   设计文档与计划
```

## 文档

- `docs/2026-12-03-开箱即用与运行时分离计划.md`：路径契约与 Phase 0–5。
- `docs/2026-12-02-可视化工作台决策.md`：看板定位与边界。
- `docs/2026-12-02-site-map-动机与目的.md`：站点包标定思路。
- `skills/site-ask/SKILL.md`、`skills/site-doctor/SKILL.md`：执行与修复契约。

## 测试

```bash
npm test        # node:test，覆盖 failure / env / bootstrap 纯逻辑
```
