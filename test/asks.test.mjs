import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { listAsks, getAsk } from '../web/lib/asks.mjs'

function makePaths() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maw-asks-'))
  return { root, mawHome: root, artifactsDir: path.join(root, 'artifacts') }
}

function writeRun(paths, runId, { meta, failure, answer, files = {} } = {}) {
  const dir = path.join(paths.artifactsDir, 'asks', runId)
  fs.mkdirSync(dir, { recursive: true })
  if (meta) fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2))
  if (failure) fs.writeFileSync(path.join(dir, 'failure.json'), JSON.stringify(failure, null, 2))
  if (answer != null) {
    const target = meta?.answer_path ? path.resolve(paths.mawHome, meta.answer_path) : path.join(dir, 'answer.md')
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, answer)
  }
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content)
  }
  return dir
}

test('listAsks returns runs newest first with answer/failure flags', () => {
  const paths = makePaths()
  writeRun(paths, '20261203-143423-doubao-01', {
    meta: { run_id: '20261203-143423-doubao-01', site: 'doubao', status: 'failed', error_class: 'selector_miss', duration_ms: 9444, map_version: 2 },
    failure: { run_id: '20261203-143423-doubao-01', site: 'doubao', status: 'failed', step: 'new_chat', error_class: 'selector_miss' },
  })
  writeRun(paths, '20261203-145919-doubao-01', {
    meta: {
      run_id: '20261203-145919-doubao-01',
      site: 'doubao',
      status: 'ok',
      answer_path: 'artifacts/asks/20261203-145919-doubao-01/doubao.md',
      prompt: '1+1',
      duration_ms: 11206,
    },
    answer: '2\n',
  })

  const asks = listAsks(paths)
  assert.equal(asks.length, 2)
  assert.equal(asks[0].run_id, '20261203-145919-doubao-01')
  assert.equal(asks[0].status, 'ok')
  assert.equal(asks[0].has_answer, true)
  assert.equal(asks[0].has_failure, false)
  assert.equal(asks[1].status, 'failed')
  assert.equal(asks[1].error_class, 'selector_miss')
  assert.equal(asks[1].has_failure, true)
})

test('listAsks tolerates missing asks dir', () => {
  const paths = makePaths()
  assert.deepEqual(listAsks(paths), [])
})

test('getAsk returns answer text, failure object and screenshot evidence', () => {
  const paths = makePaths()
  writeRun(paths, '20261203-143423-doubao-01', {
    meta: {
      run_id: '20261203-143423-doubao-01',
      site: 'doubao',
      status: 'failed',
      answer_path: null,
    },
    failure: {
      run_id: '20261203-143423-doubao-01',
      site: 'doubao',
      status: 'failed',
      step: 'new_chat',
      error_class: 'selector_miss',
      screenshot: '/somewhere/fail-new_chat.png',
    },
    files: { 'fail-new_chat.png': 'PNGDATA' },
  })

  const detail = getAsk(paths, '20261203-143423-doubao-01')
  assert.equal(detail.found, true)
  assert.equal(detail.failure.error_class, 'selector_miss')
  assert.equal(detail.answer, null)
  assert.equal(detail.screenshot_file, 'fail-new_chat.png')
  assert.deepEqual(detail.files, ['fail-new_chat.png'])
})

test('getAsk returns answer content for ok run', () => {
  const paths = makePaths()
  writeRun(paths, '20261203-145919-doubao-01', {
    meta: {
      run_id: '20261203-145919-doubao-01',
      site: 'doubao',
      status: 'ok',
      answer_path: 'artifacts/asks/20261203-145919-doubao-01/doubao.md',
    },
    answer: '答案正文\n',
  })
  const detail = getAsk(paths, '20261203-145919-doubao-01')
  assert.equal(detail.answer, '答案正文\n')
  assert.equal(detail.failure, null)
})

test('getAsk rejects path traversal and missing runs', () => {
  const paths = makePaths()
  assert.equal(getAsk(paths, '../../etc').found, false)
  assert.equal(getAsk(paths, '20261203-000000-nope-01').found, false)
})
