#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import yaml from 'js-yaml'
import { resolvePaths } from './lib/paths.mjs'

function parseArgs(argv) {
  const out = { site: null, json: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--json') out.json = true
    else if (arg === '--help' || arg === '-h') out.help = true
    else if (arg === '--site') out.site = argv[++i]
    else throw new Error(`unknown arg: ${arg}`)
  }
  return out
}

function nodeOk() {
  const major = Number(String(process.version).replace(/^v/, '').split('.')[0])
  return { ok: major >= 18, detail: process.version }
}

function browserUseDoctor() {
  const which = spawnSync('which', ['browser-use'], { encoding: 'utf8' })
  const installed = which.status === 0 && String(which.stdout || '').trim()
  if (!installed) {
    return { installed: false, chrome: false, daemon: false, connections: 0, raw: '' }
  }
  const run = spawnSync('browser-use', ['--doctor'], { encoding: 'utf8', timeout: 20000 })
  const raw = `${run.stdout || ''}\n${run.stderr || ''}`
  const conn = raw.match(/active browser connections\s*[—-]\s*(\d+)/i)
  return {
    installed: true,
    chrome: /\[ok\s*\]\s*chrome running/i.test(raw),
    daemon: /\[ok\s*\]\s*daemon alive/i.test(raw),
    connections: conn ? Number(conn[1]) : 0,
    raw: raw.trim(),
  }
}

function loadCatalogLogin(paths, siteId) {
  try {
    const p = path.join(paths.templatesDir, 'sites-catalog.yaml')
    if (!fs.existsSync(p)) return 'unknown'
    const doc = yaml.load(fs.readFileSync(p, 'utf8')) || {}
    const hit = (doc.sites || []).find((s) => s.site_id === siteId)
    return hit?.login || 'unknown'
  } catch {
    return 'unknown'
  }
}

function main() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(String(err.message || err))
    process.exit(2)
  }
  if (args.help || !args.site) {
    console.log('usage: maw preflight --site <site_id> [--json]')
    process.exit(args.help ? 0 : 2)
  }

  const paths = resolvePaths()
  const siteDir = path.join(paths.sitesDir, args.site)
  const siteYaml = path.join(siteDir, 'site.yaml')
  const steps = []
  let pkg = null

  if (!fs.existsSync(siteYaml)) {
    steps.push({ id: 'package', status: 'fail', detail: `缺少 sites/${args.site}/site.yaml` })
  } else {
    try {
      pkg = yaml.load(fs.readFileSync(siteYaml, 'utf8')) || {}
      const caps = Object.entries(pkg.capabilities || {})
        .filter(([, v]) => v === true)
        .map(([k]) => k)
        .join(',')
      steps.push({
        id: 'package',
        status: 'ok',
        detail: `sites/${args.site}/site.yaml v${pkg.meta?.map_version ?? '?'}；能力 ${caps || '-'}`,
      })
    } catch (err) {
      steps.push({ id: 'package', status: 'fail', detail: `site.yaml 解析失败：${String(err).slice(0, 120)}` })
    }
  }

  const node = nodeOk()
  steps.push({ id: 'node', status: node.ok ? 'ok' : 'fail', detail: node.detail })

  const browser = browserUseDoctor()
  steps.push({
    id: 'browser-use',
    status: browser.installed ? 'ok' : 'fail',
    detail: browser.installed ? '已安装' : '未安装 browser-use',
  })
  if (browser.installed) {
    steps.push({ id: 'chrome', status: browser.chrome ? 'ok' : 'fail', detail: browser.chrome ? 'Chrome 运行中' : 'Chrome 未运行或未开启' })
    steps.push({ id: 'daemon', status: browser.daemon ? 'ok' : 'fail', detail: browser.daemon ? 'daemon 存活' : 'daemon 未启动' })
    steps.push({
      id: 'connection',
      status: browser.connections > 0 ? 'ok' : 'fail',
      detail: browser.connections > 0 ? `浏览器连接 ${browser.connections}` : '没有活动的浏览器连接',
    })
  }

  const login = loadCatalogLogin(paths, args.site)
  steps.push({
    id: 'login',
    status: 'manual',
    detail:
      login === 'required'
        ? '该站必须登录；请确认当前 Chrome 已登录'
        : login === 'optional'
          ? '登录可选；建议先登录，避免功能受限'
          : '登录要求未知；如遇登录墙请人工登录',
  })

  const blockers = steps.filter((s) => s.status === 'fail')
  const warnings = []
  if (pkg?.capabilities?.gen_image === true) {
    warnings.push('生图能力已标定，但本仓媒体执行器尚未接入；没有宿主浏览器手时不要承诺出图')
  }

  const ok = blockers.length === 0
  const next = ok
    ? { command: `maw ask --site ${args.site} --prompt "1+1 等于几？只回答数字" --json` }
    : { action: blockers.map((s) => `修复 ${s.id}：${s.detail}`).join('；') }

  const result = {
    site: args.site,
    display_name: pkg?.meta?.display_name || args.site,
    package_dir: `sites/${args.site}`,
    ok,
    steps,
    blockers,
    warnings,
    next,
  }

  if (args.json) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.log(`${args.site} (${result.display_name})  ${ok ? 'READY' : 'NOT READY'}`)
    for (const s of steps) console.log(`[${s.status}] ${s.id}: ${s.detail}`)
    for (const w of warnings) console.log(`[warn] ${w}`)
    console.log(`next: ${next.command || next.action}`)
  }
  process.exit(ok ? 0 : 2)
}

main()
