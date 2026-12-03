import { spawnSync } from 'node:child_process'

export function nodeOk(version = process.version) {
  const major = Number(String(version).replace(/^v/, '').split('.')[0])
  return { ok: major >= 18, detail: version }
}

export function parseDoctorOutput(raw) {
  const text = String(raw || '')
  const conn = text.match(/active browser connections\s*[—-]\s*(\d+)/i)
  return {
    chrome: /\[ok\s*\]\s*chrome running/i.test(text),
    daemon: /\[ok\s*\]\s*daemon alive/i.test(text),
    connections: conn ? Number(conn[1]) : 0,
  }
}

export function npmOk() {
  const run = spawnSync('npm', ['--version'], { encoding: 'utf8' })
  return {
    ok: run.status === 0,
    detail: String(run.stdout || run.stderr || '').trim(),
  }
}

export function browserUseDoctor() {
  const which = spawnSync('which', ['browser-use'], { encoding: 'utf8' })
  const installed = which.status === 0 && String(which.stdout || '').trim()
  if (!installed) {
    return { installed: false, chrome: false, daemon: false, connections: 0, raw: '' }
  }
  const run = spawnSync('browser-use', ['--doctor'], { encoding: 'utf8', timeout: 20000 })
  const raw = `${run.stdout || ''}\n${run.stderr || ''}`
  return {
    installed: true,
    ...parseDoctorOutput(raw),
    raw: raw.trim(),
  }
}

export function checkEnvironment() {
  const node = nodeOk()
  const npm = npmOk()
  const browser = browserUseDoctor()
  return {
    node,
    npm,
    browser,
    ok: node.ok && npm.ok && browser.installed,
    ready: node.ok && npm.ok && browser.installed && browser.chrome && browser.daemon && browser.connections > 0,
  }
}
