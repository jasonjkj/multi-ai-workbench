#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolvePaths } from './lib/paths.mjs'
import { loadEnvFiles } from './lib/env.mjs'
import { checkEnvironment } from './lib/syscheck.mjs'
import { planInstall, applyInstall } from './lib/bootstrap.mjs'

const EXIT_OK = 0
const EXIT_BLOCKED = 2

function usage() {
  console.log(
    [
      'usage: maw bootstrap [--check] [--force] [--home <dir>] [--json]',
      '',
      '  --check        只检查环境与安装计划，不落盘',
      '  --force        覆盖运行时已有的 sites/config 文件（.env 永不覆盖）',
      '  --home <dir>   指定运行时目录（默认 MAW_HOME 或 ~/.multi-ai-workbench）',
    ].join('\n'),
  )
}

function parseArgs(argv) {
  const out = { check: false, force: false, home: null, json: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--check' || arg === '--no-install') out.check = true
    else if (arg === '--force') out.force = true
    else if (arg === '--json') out.json = true
    else if (arg === '--help' || arg === '-h') out.help = true
    else if (arg === '--home') out.home = argv[++i]
    else throw new Error(`unknown arg: ${arg}`)
  }
  return out
}

function readVersion(repoRoot) {
  try {
    return JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).version || '0.0.0'
  } catch {
    return '0.0.0'
  }
}

function describeCheck(label, ok, detail, manual = false) {
  return { id: label, status: manual ? 'manual' : ok ? 'ok' : 'fail', detail }
}

function main() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(String(err.message || err))
    usage()
    process.exit(EXIT_BLOCKED)
  }
  if (args.help) {
    usage()
    process.exit(EXIT_OK)
  }

  const paths = resolvePaths()
  loadEnvFiles(paths)
  const env = checkEnvironment()

  const targetHome = args.home
    ? path.resolve(args.home)
    : process.env.MAW_HOME
      ? path.resolve(process.env.MAW_HOME)
      : paths.mode === 'installed'
        ? paths.mawHome
        : path.join(os.homedir(), '.multi-ai-workbench')

  const inPlace = path.resolve(targetHome) === path.resolve(paths.repoRoot)
  const checks = [
    describeCheck('node', env.node.ok, env.node.detail),
    describeCheck('npm', env.npm.ok, env.npm.detail || '未找到 npm'),
    describeCheck(
      'browser-use',
      env.browser.installed,
      env.browser.installed ? '已安装' : '未安装 browser-use',
    ),
  ]
  if (env.browser.installed) {
    checks.push(describeCheck('chrome', env.browser.chrome, env.browser.chrome ? 'Chrome 运行中' : 'Chrome 未运行'))
    checks.push(describeCheck('daemon', env.browser.daemon, env.browser.daemon ? 'daemon 存活' : 'daemon 未启动'))
    checks.push(
      describeCheck(
        'connection',
        env.browser.connections > 0,
        env.browser.connections > 0
          ? `浏览器连接 ${env.browser.connections}`
          : '无活动连接：请在 Chrome 打开 chrome://inspect/#remote-debugging 并允许远程调试',
        false,
      ),
    )
  }

  const blockers = checks.filter((c) => c.status === 'fail' && c.id !== 'connection')

  const plan = inPlace
    ? { sourceRoot: paths.repoRoot, targetHome, actions: [] }
    : planInstall({
        sourceRoot: paths.repoRoot,
        targetHome,
        force: args.force,
        version: readVersion(paths.repoRoot),
      })

  const installed = []
  if (!args.check && !inPlace) installed.push(...applyInstall(plan))

  const next = []
  if (blockers.length) next.push('修复上面 [fail] 项后重跑 maw bootstrap')
  if (blockers.some((b) => ['node', 'npm'].includes(b.id))) {
    next.push('安装 Node ≥ 18 与 npm')
  }
  if (env.browser.installed) {
    if (!env.browser.chrome) next.push('启动 Chrome')
    if (!env.browser.daemon) next.push('确认 browser-use daemon 存活（browser-use --doctor）')
    if (env.browser.connections === 0) {
      next.push('Chrome 打开 chrome://inspect/#remote-debugging，勾选并 Allow 远程调试')
    }
  } else {
    next.push('安装 browser-use（browser-harness）')
  }
  if (!blockers.length && env.ready) {
    next.push('maw ask --site doubao --prompt "1+1 等于几？只回答数字"')
    next.push('maw web')
  }

  const result = {
    mode: paths.mode,
    repo_root: paths.repoRoot,
    target_home: targetHome,
    in_place: inPlace,
    check_only: args.check,
    ok: !blockers.length,
    ready: env.ready && !blockers.length,
    checks,
    blockers,
    plan: plan.actions.map((a) => ({
      type: a.type,
      to: a.to,
      ...(a.reason ? { reason: a.reason } : {}),
    })),
    installed: installed.map((a) => ({ type: a.type, to: a.to })),
    next,
  }

  if (args.json) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.log(`mode:        ${result.mode}`)
    console.log(`repo:        ${result.repo_root}`)
    console.log(`target:      ${targetHome}${inPlace ? '  (in-place, 跳过复制)' : ''}`)
    for (const c of checks) console.log(`[${c.status}] ${c.id}: ${c.detail}`)
    if (!args.check && !inPlace) {
      console.log(`installed:   ${installed.length} 项写入 ${targetHome}`)
    } else if (args.check && !inPlace) {
      console.log(`plan:        ${result.plan.length} 项（--check 未落盘）`)
    }
    console.log('next:')
    for (const line of next) console.log(`  ${line}`)
  }

  process.exit(blockers.length ? EXIT_BLOCKED : EXIT_OK)
}

main()
