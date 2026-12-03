import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import yaml from 'js-yaml'
import { nodeOk, parseDoctorOutput } from '../scripts/lib/syscheck.mjs'
import { planInstall, applyInstall } from '../scripts/lib/bootstrap.mjs'

function makeSource() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maw-src-'))
  fs.mkdirSync(path.join(root, 'sites', 'doubao'), { recursive: true })
  fs.writeFileSync(path.join(root, 'sites', 'doubao', 'site.yaml'), 'meta:\n  site_id: doubao\n')
  fs.mkdirSync(path.join(root, 'config'), { recursive: true })
  fs.writeFileSync(path.join(root, 'config', 'media-run.yaml'), 'schema_version: 1\n')
  fs.writeFileSync(path.join(root, '.env.example'), 'SITE_MAP_COOKIE_FILE=\n')
  return root
}

test('nodeOk requires node 18+', () => {
  assert.equal(nodeOk('v17.9.0').ok, false)
  assert.equal(nodeOk('v18.0.0').ok, true)
  assert.equal(nodeOk('v23.1.0').ok, true)
})

test('parseDoctorOutput extracts chrome, daemon and connections', () => {
  const raw = [
    '[ok] chrome running',
    '[ok] daemon alive',
    'active browser connections — 2',
  ].join('\n')
  assert.deepEqual(parseDoctorOutput(raw), { chrome: true, daemon: true, connections: 2 })

  assert.deepEqual(parseDoctorOutput('nothing here'), {
    chrome: false,
    daemon: false,
    connections: 0,
  })
})

test('fresh install plan copies sites/config, seeds .env and writes marker', () => {
  const sourceRoot = makeSource()
  const targetHome = fs.mkdtempSync(path.join(os.tmpdir(), 'maw-home-'))

  const plan = planInstall({ sourceRoot, targetHome, version: '0.1.0' })
  const types = plan.actions.map((a) => a.type)
  assert.ok(types.includes('copyDir'))
  assert.ok(types.includes('writeMarker'))
  assert.ok(plan.actions.some((a) => a.type === 'copyFile' && a.to.endsWith('.env')))

  applyInstall(plan)

  assert.ok(fs.existsSync(path.join(targetHome, 'sites', 'doubao', 'site.yaml')))
  assert.ok(fs.existsSync(path.join(targetHome, 'config', 'media-run.yaml')))
  assert.ok(fs.existsSync(path.join(targetHome, '.env')))

  const marker = yaml.load(fs.readFileSync(path.join(targetHome, 'maw.yaml'), 'utf8'))
  assert.equal(marker.schema_version, 1)
  assert.equal(marker.version, '0.1.0')
  assert.equal(marker.source_root, sourceRoot)
})

test('existing .env is preserved on reinstall', () => {
  const sourceRoot = makeSource()
  const envPath = path.join(sourceRoot, '.env.example')
  const targetHome = fs.mkdtempSync(path.join(os.tmpdir(), 'maw-home-'))
  fs.writeFileSync(path.join(targetHome, '.env'), 'KEEP=1\n')

  const plan = planInstall({ sourceRoot, targetHome, version: '0.1.0' })
  applyInstall(plan)

  assert.equal(fs.readFileSync(path.join(targetHome, '.env'), 'utf8'), 'KEEP=1\n')
  assert.ok(envPath)
})

test('force overwrites existing site files, default does not', () => {
  const sourceRoot = makeSource()
  const targetHome = fs.mkdtempSync(path.join(os.tmpdir(), 'maw-home-'))
  fs.mkdirSync(path.join(targetHome, 'sites', 'doubao'), { recursive: true })
  const targetSite = path.join(targetHome, 'sites', 'doubao', 'site.yaml')
  fs.writeFileSync(targetSite, 'old: true\n')

  applyInstall(planInstall({ sourceRoot, targetHome, version: '0.1.0' }))
  assert.equal(fs.readFileSync(targetSite, 'utf8'), 'old: true\n')

  applyInstall(planInstall({ sourceRoot, targetHome, version: '0.1.0', force: true }))
  assert.match(fs.readFileSync(targetSite, 'utf8'), /site_id: doubao/)
})
