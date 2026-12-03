import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildWorkorder, formatWorkorder } from '../scripts/lib/failure.mjs'

function makePaths() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maw-failure-'))
  return {
    root,
    mawHome: root,
    artifactsDir: path.join(root, 'artifacts'),
  }
}

function writeRun(paths, runId, { meta, failure, answer } = {}) {
  const dir = path.join(paths.artifactsDir, 'asks', runId)
  fs.mkdirSync(dir, { recursive: true })
  if (meta) fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2))
  if (failure) fs.writeFileSync(path.join(dir, 'failure.json'), JSON.stringify(failure, null, 2))
  if (answer != null) {
    const target = meta?.answer_path
      ? path.resolve(paths.mawHome, meta.answer_path)
      : path.join(dir, 'answer.md')
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, answer)
  }
  return dir
}

test('failed run exposes triage fields and routes to site-doctor', () => {
  const paths = makePaths()
  writeRun(paths, '20261203-143423-doubao-01', {
    meta: {
      run_id: '20261203-143423-doubao-01',
      site: 'doubao',
      status: 'failed',
      answer_path: null,
      failure_path: 'artifacts/asks/20261203-143423-doubao-01/failure.json',
      map_version: 2,
      error_class: 'selector_miss',
      duration_ms: 9444,
    },
    failure: {
      run_id: '20261203-143423-doubao-01',
      site: 'doubao',
      status: 'failed',
      step: 'new_chat',
      selector: 'css=button[aria-label="新对话"]',
      screenshot: '/tmp/fail-new_chat.png',
      dom_excerpt: '新对话 ...',
      map_version: 2,
      error_class: 'selector_miss',
      hint: '找不到新建会话控件，地图可能需要校准',
      duration_ms: 9444,
    },
  })

  const wo = buildWorkorder(paths, '20261203-143423-doubao-01')

  assert.equal(wo.found, true)
  assert.equal(wo.site, 'doubao')
  assert.equal(wo.status, 'failed')
  assert.equal(wo.error_class, 'selector_miss')
  assert.equal(wo.step, 'new_chat')
  assert.equal(wo.map_version, 2)
  assert.equal(wo.screenshot, '/tmp/fail-new_chat.png')
  assert.match(wo.failure_path, /failure\.json$/)
  assert.equal(wo.next.skill, 'site-doctor')

  const text = formatWorkorder(wo)
  assert.match(text, /20261203-143423-doubao-01/)
  assert.match(text, /selector_miss/)
  assert.match(text, /site-doctor/)
  assert.match(text, /fail-new_chat\.png/)
})

test('ok run reports no failure and returns answer text', () => {
  const paths = makePaths()
  writeRun(paths, '20261203-145919-doubao-01', {
    meta: {
      run_id: '20261203-145919-doubao-01',
      site: 'doubao',
      status: 'ok',
      answer_path: 'artifacts/asks/20261203-145919-doubao-01/doubao.md',
      failure_path: null,
      map_version: 3,
      error_class: null,
      duration_ms: 11206,
      prompt: '1+1 等于几？只回答数字',
    },
    answer: '2\n',
  })

  const wo = buildWorkorder(paths, '20261203-145919-doubao-01')

  assert.equal(wo.found, true)
  assert.equal(wo.status, 'ok')
  assert.equal(wo.error_class, null)
  assert.equal(wo.answer, '2\n')
  assert.match(wo.answer_path, /doubao\.md$/)
  assert.equal(wo.next.skill, null)
  assert.match(formatWorkorder(wo), /未失败/)
})

test('missing run is reported as not found', () => {
  const paths = makePaths()
  const wo = buildWorkorder(paths, '20261203-000000-doubao-01')
  assert.equal(wo.found, false)
  assert.equal(wo.status, 'missing')
  assert.equal(wo.next.skill, null)
  assert.match(wo.next.action, /未找到/)
})

test('login wall routes to human, not doctor', () => {
  const paths = makePaths()
  writeRun(paths, '20261203-150000-deepseek-01', {
    failure: {
      run_id: '20261203-150000-deepseek-01',
      site: 'deepseek',
      status: 'failed',
      step: 'auth',
      error_class: 'login_wall',
      hint: '需要人工登录',
    },
  })
  const wo = buildWorkorder(paths, '20261203-150000-deepseek-01')
  assert.equal(wo.error_class, 'login_wall')
  assert.equal(wo.next.skill, null)
  assert.match(wo.next.action, /人工/)
})

test('run id with path traversal is rejected', () => {
  const paths = makePaths()
  const wo = buildWorkorder(paths, '../../etc')
  assert.equal(wo.found, false)
  assert.equal(wo.status, 'invalid')
})
