import fs from 'node:fs'
import path from 'node:path'

const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i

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

export function asksDir(paths) {
  return path.join(paths.artifactsDir, 'asks')
}

function within(root, abs) {
  return path.resolve(abs).startsWith(path.resolve(root) + path.sep)
}

export function listAsks(paths) {
  const dir = asksDir(paths)
  if (!fs.existsSync(dir)) return []

  const out = []
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isDirectory() || ent.name.startsWith('.') || ent.name.startsWith('_')) continue
    const runDir = path.join(dir, ent.name)
    const meta = readJson(path.join(runDir, 'meta.json'))
    const failure = readJson(path.join(runDir, 'failure.json'))
    if (!meta && !failure) continue

    const answerAbs = meta?.answer_path ? path.resolve(paths.mawHome, meta.answer_path) : null
    const hasAnswer = Boolean(answerAbs && within(runDir, answerAbs) && fs.existsSync(answerAbs))

    out.push({
      run_id: meta?.run_id || failure?.run_id || ent.name,
      dir: ent.name,
      site: meta?.site || failure?.site || null,
      status: failure?.status || meta?.status || 'unknown',
      error_class: failure?.error_class || meta?.error_class || null,
      step: failure?.step || null,
      prompt: meta?.prompt || null,
      map_version: meta?.map_version ?? failure?.map_version ?? null,
      duration_ms: meta?.duration_ms ?? failure?.duration_ms ?? null,
      has_answer: hasAnswer,
      has_failure: Boolean(failure),
    })
  }

  out.sort((a, b) => String(b.run_id).localeCompare(String(a.run_id)))
  return out
}

export function getAsk(paths, runId) {
  if (!isSafeRunId(runId)) return { found: false, run_id: runId, status: 'invalid' }

  const runDir = path.join(asksDir(paths), runId)
  if (!fs.existsSync(runDir)) return { found: false, run_id: runId, status: 'missing' }

  const meta = readJson(path.join(runDir, 'meta.json'))
  const failure = readJson(path.join(runDir, 'failure.json'))

  const answerAbs = meta?.answer_path ? path.resolve(paths.mawHome, meta.answer_path) : null
  let answer = null
  if (answerAbs && within(runDir, answerAbs) && fs.existsSync(answerAbs)) {
    try {
      answer = fs.readFileSync(answerAbs, 'utf8')
    } catch {
      answer = null
    }
  }

  const files = fs
    .readdirSync(runDir, { withFileTypes: true })
    .filter((e) => e.isFile() && IMAGE_EXT.test(e.name))
    .map((e) => e.name)

  let screenshotFile = null
  if (failure?.screenshot) {
    const base = path.basename(String(failure.screenshot))
    if (files.includes(base)) screenshotFile = base
  }

  return {
    found: true,
    run_id: meta?.run_id || failure?.run_id || runId,
    dir: runDir,
    site: meta?.site || failure?.site || null,
    status: failure?.status || meta?.status || 'unknown',
    meta,
    failure,
    answer,
    files,
    screenshot_file: screenshotFile,
  }
}

export function evidencePath(paths, runId, file) {
  if (!isSafeRunId(runId)) return null
  if (!file || file.includes('/') || file.includes('\\') || file.includes('..')) return null
  const runDir = path.join(asksDir(paths), runId)
  const abs = path.join(runDir, file)
  if (!within(runDir, abs)) return null
  return fs.existsSync(abs) ? abs : null
}
