import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseEnv, applyEnv, loadEnvFiles } from '../scripts/lib/env.mjs'

test('parseEnv handles comments, export, quotes and inline comments', () => {
  const parsed = parseEnv(
    [
      '# comment',
      '',
      'PLAIN=value',
      'export EXPORTED=hello',
      'QUOTED="a b c"',
      "SINGLE='x=y'",
      'INLINE=value # trailing',
      'HASH_NO_SPACE=abc#def',
      'ODOO_TOKEN=a=b=c',
      'not a pair',
      '=bad',
    ].join('\n'),
  )

  assert.deepEqual(parsed, {
    PLAIN: 'value',
    EXPORTED: 'hello',
    QUOTED: 'a b c',
    SINGLE: 'x=y',
    INLINE: 'value',
    HASH_NO_SPACE: 'abc#def',
    ODOO_TOKEN: 'a=b=c',
  })
})

test('applyEnv does not override existing non-empty values', () => {
  const target = { A: 'keep', B: '' }
  const applied = applyEnv(target, { A: 'new', B: 'filled', C: 'added' })
  assert.deepEqual(target, { A: 'keep', B: 'filled', C: 'added' })
  assert.deepEqual(applied.sort(), ['B', 'C'])
})

test('loadEnvFiles reads runtime env and repo env, filling only missing vars', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maw-env-'))
  const runtimeEnv = path.join(root, 'runtime.env')
  const repoEnv = path.join(root, '.env')
  fs.writeFileSync(runtimeEnv, 'RUNTIME_ONLY=yes\nSHARED=runtime\n')
  fs.writeFileSync(repoEnv, 'REPO_ONLY=yes\nSHARED=repo\n')

  const target = { SHARED: 'shell' }
  const result = loadEnvFiles({ envFile: runtimeEnv, repoRoot: root }, target)

  assert.equal(target.SHARED, 'shell')
  assert.equal(target.RUNTIME_ONLY, 'yes')
  assert.equal(target.REPO_ONLY, 'yes')
  assert.deepEqual(result.files.sort(), [repoEnv, runtimeEnv].sort())
})
