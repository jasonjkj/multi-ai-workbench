#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { resolvePaths } from './lib/paths.mjs'
import { loadEnvFiles } from './lib/env.mjs'
import { runBrowserJob } from './lib/browser-hand.mjs'

const EXIT_OK = 0
const EXIT_FIXABLE = 2
const EXIT_HUMAN = 3

const FIXABLE = new Set(['map_missing', 'selector_miss', 'stream_stuck', 'answer_empty', 'input_failed'])
const HUMAN = new Set(['login_wall', 'captcha', 'site_down', 'browser_unavailable'])

function usage() {
  const lines = [
    'usage:',
    '  node scripts/ask.mjs --site <site_id> --prompt "<question>" [--json]',
    '  node scripts/ask.mjs --sites <site_id,site_id> --prompt "<question>" [--json]',
  ]
  console.log(lines.join('\n'))
}

function parseArgs(argv) {
  const out = { site: null, sites: [], prompt: null, json: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--json') out.json = true
    else if (arg === '--help' || arg === '-h') out.help = true
    else if (arg === '--site') out.site = argv[++i]
    else if (arg === '--sites') out.sites = String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean)
    else if (arg === '--prompt') out.prompt = argv[++i]
    else throw new Error(`unknown arg: ${arg}`)
  }
  return out
}

function pad(n) {
  return String(n).padStart(2, '0')
}

function makeRunId(site, asksDir) {
  const d = new Date()
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  for (let seq = 1; seq < 100; seq++) {
    const runId = `${stamp}-${site}-${pad(seq)}`
    if (!fs.existsSync(path.join(asksDir, runId))) return runId
  }
  throw new Error('run id 冲突过多')
}

function writeJson(file, value) {
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n')
  fs.renameSync(tmp, file)
}

function hasSelector(control) {
  return Boolean(control?.css || control?.xpath || control?.testid || control?.role || control?.name)
}

function validateMap(map, site) {
  if (!map || typeof map !== 'object') return '地图不是有效的 YAML 对象'
  if (map.schema_version === undefined) return '地图缺少 schema_version'
  if (map.meta?.site_id !== site) return `地图 site_id=${map.meta?.site_id ?? '无'} 与请求 ${site} 不一致`
  if (!map.site?.entry_url) return '地图缺少 site.entry_url'
  const controls = map.controls || {}
  for (const key of ['input', 'send', 'assistant_message']) {
    const control = controls[key]
    if (!control || control.presence === 'absent') return `地图缺少可用控件 controls.${key}`
    if (!hasSelector(control) && !(key !== 'assistant_message' && control.fallback_coords?.x != null && control.fallback_coords?.y != null)) {
      return `控件 controls.${key} 没有任何定位信息`
    }
  }
  return null
}

function classifyExit(errorClass) {
  if (!errorClass) return EXIT_OK
  if (HUMAN.has(errorClass)) return EXIT_HUMAN
  return EXIT_FIXABLE
}

function relativeToMawHome(paths, file) {
  if (!file) return null
  return path.relative(paths.mawHome, file).split(path.sep).join('/')
}

function failureFromMap({ runId, site, paths, errorClass, step, selector, hint, mapVersion = null, durationMs = 0 }) {
  const runDir = path.join(paths.artifactsDir, 'asks', runId)
  fs.mkdirSync(runDir, { recursive: true })
  const failurePath = path.join(runDir, 'failure.json')
  const failure = {
    run_id: runId,
    site,
    status: 'failed',
    step,
    selector: selector ?? null,
    screenshot: null,
    dom_excerpt: null,
    map_version: mapVersion,
    error_class: errorClass,
    hint: hint ?? null,
    duration_ms: durationMs,
  }
  writeJson(failurePath, failure)
  writeMeta(paths, runDir, {
    run_id: runId,
    site,
    status: 'failed',
    answer_path: null,
    failure_path: relativeToMawHome(paths, failurePath),
    map_version: mapVersion,
    error_class: errorClass,
    duration_ms: durationMs,
  })
  return {
    result: {
      run_id: runId,
      site,
      status: 'failed',
      answer: null,
      answer_path: null,
      duration_ms: durationMs,
      map_version: mapVersion,
      error_class: errorClass,
      hint: hint ?? null,
      failure_path: relativeToMawHome(paths, failurePath),
    },
    exitCode: classifyExit(errorClass),
  }
}

function writeMeta(paths, runDir, meta) {
  writeJson(path.join(runDir, 'meta.json'), meta)
}

async function askOne({ site, prompt, paths }) {
  const started = Date.now()
  const asksDir = path.join(paths.artifactsDir, 'asks')
  fs.mkdirSync(asksDir, { recursive: true })
  const runId = makeRunId(site, asksDir)
  const runDir = path.join(asksDir, runId)
  fs.mkdirSync(runDir, { recursive: true })

  const mapPath = path.join(paths.sitesDir, site, 'site.yaml')
  if (!fs.existsSync(mapPath)) {
    return failureFromMap({
      runId, site, paths,
      errorClass: 'map_missing', step: 'map', selector: `sites/${site}/site.yaml`,
      hint: '未找到站点包，需要先标定（site-map-collect）',
      durationMs: Date.now() - started,
    })
  }

  let map
  try {
    map = yaml.load(fs.readFileSync(mapPath, 'utf8'))
  } catch (err) {
    return failureFromMap({
      runId, site, paths,
      errorClass: 'map_missing', step: 'map', selector: `sites/${site}/site.yaml`,
      hint: `站点包 YAML 解析失败：${String(err).slice(0, 200)}`,
      durationMs: Date.now() - started,
    })
  }

  const mapVersion = map?.meta?.map_version ?? null
  const invalid = validateMap(map, site)
  if (invalid) {
    return failureFromMap({
      runId, site, paths,
      errorClass: 'map_missing', step: 'map', selector: `sites/${site}/site.yaml`,
      hint: invalid,
      mapVersion,
      durationMs: Date.now() - started,
    })
  }

  const jobPath = path.join(runDir, 'job.json')
  const resultPath = path.join(runDir, 'browser-result.json')
  writeJson(jobPath, { map, prompt, run_dir: runDir, result_path: resultPath, map_path: mapPath })

  const runner = await runBrowserJob({
    jobPath,
    resultPath,
    timeoutMs: Number(map.flow?.reply_timeout_ms || 120000) + 90000,
  })

  let browserResult = null
  if (fs.existsSync(resultPath)) {
    try {
      browserResult = JSON.parse(fs.readFileSync(resultPath, 'utf8'))
    } catch (err) {
      browserResult = null
    }
  }

  if (!browserResult) {
    const stderrTail = String(runner.stderr || '').slice(-1200)
    const connectionIssue = /timed out|connect|daemon|websocket/i.test(stderrTail)
    const errorClass = connectionIssue ? 'browser_unavailable' : 'executor_error'
    return failureFromMap({
      runId, site, paths,
      errorClass, step: 'browser', selector: 'browser-use',
      hint: runner.spawnError
        ? `无法启动 browser-use：${stderrTail.slice(0, 300)}`
        : (runner.timedOut
          ? '浏览器流程硬超时，未产出结果'
          : `执行器未产出结果：${stderrTail.slice(0, 300)}`),
      mapVersion,
      durationMs: Date.now() - started,
    })
  }

  const durationMs = Date.now() - started
  if (browserResult.ok && browserResult.answer) {
    const answerPath = path.join(runDir, `${site}.md`)
    fs.writeFileSync(answerPath, String(browserResult.answer).replace(/\s+$/, '') + '\n')
    writeMeta(paths, runDir, {
      run_id: runId,
      site,
      status: 'ok',
      answer_path: relativeToMawHome(paths, answerPath),
      failure_path: null,
      map_version: mapVersion,
      error_class: null,
      duration_ms: durationMs,
      prompt,
      map_path: relativeToMawHome(paths, mapPath),
    })
    return {
      result: {
        run_id: runId,
        site,
        status: 'ok',
        answer: String(browserResult.answer).slice(0, 4000),
        answer_path: relativeToMawHome(paths, answerPath),
        duration_ms: durationMs,
        map_version: mapVersion,
        error_class: null,
        failure_path: null,
      },
      exitCode: EXIT_OK,
    }
  }

  const errorClass = browserResult.error_class || 'executor_error'
  const failurePath = path.join(runDir, 'failure.json')
  const failure = {
    run_id: runId,
    site,
    status: 'failed',
    step: browserResult.step ?? 'unknown',
    selector: browserResult.selector ?? null,
    screenshot: browserResult.screenshot ?? null,
    dom_excerpt: browserResult.dom_excerpt ?? null,
    page_url: browserResult.page_url ?? null,
    map_version: mapVersion,
    error_class: errorClass,
    hint: browserResult.hint ?? null,
    partial_answer: browserResult.partial_answer ?? null,
    duration_ms: durationMs,
  }
  writeJson(failurePath, failure)
  writeMeta(paths, runDir, {
    run_id: runId,
    site,
    status: 'failed',
    answer_path: null,
    failure_path: relativeToMawHome(paths, failurePath),
    map_version: mapVersion,
    error_class: errorClass,
    duration_ms: durationMs,
    prompt,
    map_path: relativeToMawHome(paths, mapPath),
  })
  return {
    result: {
      run_id: runId,
      site,
      status: 'failed',
      answer: null,
      answer_path: null,
      duration_ms: durationMs,
      map_version: mapVersion,
      error_class: errorClass,
      hint: browserResult.hint ?? null,
      failure_path: relativeToMawHome(paths, failurePath),
    },
    exitCode: classifyExit(errorClass),
  }
}

function printHuman(outcome) {
  const r = outcome.result
  if (r.status === 'ok') {
    const preview = r.answer.replace(/\s+/g, ' ').slice(0, 120)
    console.log(`${r.site}  ok  ${(r.duration_ms / 1000).toFixed(1)}s  ${preview}`)
  } else {
    const hint = r.hint ? `  ${String(r.hint).replace(/\s+/g, ' ').slice(0, 160)}` : ''
    console.log(`${r.site}  failed  ${r.error_class}  ${r.failure_path || ''}${hint}`)
  }
}

async function main() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(String(err.message || err))
    usage()
    process.exit(EXIT_FIXABLE)
  }
  if (args.help || (!args.site && !args.sites.length) || !args.prompt) {
    usage()
    process.exit(args.help ? EXIT_OK : EXIT_FIXABLE)
  }

  const sites = args.site ? [args.site] : args.sites
  if (args.site && args.sites.length) {
    console.error('--site 与 --sites 不能同时使用')
    process.exit(EXIT_FIXABLE)
  }
  const badId = sites.find((s) => !/^[a-z0-9][a-z0-9_-]*$/.test(s))
  if (badId) {
    console.error(`非法站点 id: ${badId}`)
    process.exit(EXIT_FIXABLE)
  }

  const paths = resolvePaths()
  loadEnvFiles(paths)
  const outcomes = []
  for (const site of sites) {
    outcomes.push(await askOne({ site, prompt: args.prompt, paths }))
  }

  if (args.json) {
    const payload = outcomes.length === 1 ? outcomes[0].result : outcomes.map((o) => o.result)
    console.log(JSON.stringify(payload))
  } else {
    for (const outcome of outcomes) printHuman(outcome)
  }

  const exitCode = outcomes.reduce((max, o) => Math.max(max, o.exitCode), EXIT_OK)
  process.exit(exitCode)
}

main()
