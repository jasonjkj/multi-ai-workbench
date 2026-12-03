import fs from 'node:fs'
import path from 'node:path'

const FIXABLE = new Set([
  'map_missing',
  'selector_miss',
  'stream_stuck',
  'answer_empty',
  'input_failed',
  'executor_error',
])
const HUMAN = new Set(['login_wall', 'captcha', 'site_down', 'browser_unavailable'])

export function isSafeRunId(runId) {
  return typeof runId === 'string' && /^[0-9A-Za-z][0-9A-Za-z._-]*$/.test(runId) && !runId.includes('..')
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function suggestNext(status, errorClass) {
  if (status === 'missing') {
    return { skill: null, action: '未找到该 run；检查 run_id 或 artifacts/asks 目录。' }
  }
  if (status === 'ok') {
    return { skill: null, action: '该 run 未失败；查看 answer_path 获取答案正文。' }
  }
  if (HUMAN.has(errorClass)) {
    return {
      skill: null,
      action:
        errorClass === 'browser_unavailable'
          ? '需人工：Chrome 未开启远程调试或 browser-use daemon 未就绪。'
          : '需人工处理（登录墙 / 验证码 / 站点异常），不要自动重试。',
    }
  }
  if (FIXABLE.has(errorClass)) {
    return {
      skill: 'site-doctor',
      action: `转 site-doctor：读本工单修 sites/<site>/site.yaml，冒烟后重放 1 次。`,
    }
  }
  return { skill: null, action: '错误分类未知；先人工查看 failure.json 与截图。' }
}

export function buildWorkorder(paths, runId) {
  if (!isSafeRunId(runId)) {
    return {
      found: false,
      run_id: runId,
      status: 'invalid',
      site: null,
      error_class: null,
      next: { skill: null, action: '非法 run_id：只允许字母、数字、点、下划线、短横线。' },
    }
  }

  const runDir = path.join(paths.artifactsDir, 'asks', runId)
  const found = fs.existsSync(runDir)
  const metaPath = path.join(runDir, 'meta.json')
  const failurePath = path.join(runDir, 'failure.json')
  const meta = readJson(metaPath)
  const failure = readJson(failurePath)

  let answerPath = null
  let answer = null
  if (meta?.answer_path) {
    const abs = path.resolve(paths.mawHome, meta.answer_path)
    if (abs.startsWith(path.resolve(runDir) + path.sep) || abs === path.resolve(runDir)) {
      answerPath = abs
      try {
        answer = fs.readFileSync(abs, 'utf8')
      } catch {
        answer = null
      }
    }
  }

  const status = failure?.status || meta?.status || (found ? 'unknown' : 'missing')
  const errorClass = failure?.error_class || meta?.error_class || null

  return {
    found,
    run_id: runId,
    site: failure?.site || meta?.site || null,
    status,
    error_class: errorClass,
    step: failure?.step || null,
    selector: failure?.selector || null,
    hint: failure?.hint || null,
    dom_excerpt: failure?.dom_excerpt || null,
    map_version: failure?.map_version ?? meta?.map_version ?? null,
    duration_ms: failure?.duration_ms ?? meta?.duration_ms ?? null,
    prompt: meta?.prompt || null,
    run_dir: runDir,
    meta_path: found ? metaPath : null,
    failure_path: failure ? failurePath : null,
    answer_path: answerPath,
    screenshot: failure?.screenshot || null,
    answer,
    next: suggestNext(status, errorClass),
  }
}

function oneLine(value, max = 120) {
  if (value == null || value === '') return '-'
  return String(value).replace(/\s+/g, ' ').slice(0, max)
}

export function formatWorkorder(wo) {
  if (!wo.found) {
    return [`run_id:   ${wo.run_id}`, `status:   ${wo.status}`, `next:     ${wo.next?.action || '-'}`].join('\n')
  }
  const lines = [
    `run_id:       ${wo.run_id}`,
    `site:         ${wo.site ?? '-'}`,
    `status:       ${wo.status}`,
    `error_class:  ${wo.error_class ?? '-'}`,
    `step:         ${wo.step ?? '-'}`,
    `map_version:  ${wo.map_version ?? '-'}`,
    `duration:     ${wo.duration_ms != null ? `${wo.duration_ms}ms` : '-'}`,
    `prompt:       ${oneLine(wo.prompt)}`,
    `selector:     ${oneLine(wo.selector, 200)}`,
    `hint:         ${oneLine(wo.hint, 200)}`,
    `run_dir:      ${wo.run_dir}`,
    `failure:      ${wo.failure_path ?? '-'}`,
    `answer:       ${wo.answer_path ?? '-'}`,
    `screenshot:   ${wo.screenshot ?? '-'}`,
    `next:         ${wo.next?.skill ? `[${wo.next.skill}] ` : ''}${wo.next?.action ?? '-'}`,
  ]
  if (wo.dom_excerpt) lines.push(`dom_excerpt:  ${oneLine(wo.dom_excerpt, 300)}`)
  return lines.join('\n')
}
