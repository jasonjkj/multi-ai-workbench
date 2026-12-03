import fs from 'node:fs'
import path from 'node:path'

export function parseEnv(text) {
  const out = {}
  for (const raw of String(text).split(/\r?\n/)) {
    let line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('export ')) line = line.slice('export '.length).trim()
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1)
    } else {
      const inline = value.indexOf(' #')
      if (inline >= 0) value = value.slice(0, inline).trim()
    }
    out[key] = value
  }
  return out
}

export function applyEnv(target, source) {
  const applied = []
  for (const [key, value] of Object.entries(source)) {
    if (target[key] === undefined || target[key] === '') {
      target[key] = value
      applied.push(key)
    }
  }
  return applied
}

export function loadEnvFiles(paths, target = process.env) {
  const candidates = []
  if (paths.envFile) candidates.push(paths.envFile)
  if (paths.repoRoot) {
    const repoEnv = path.join(paths.repoRoot, '.env')
    if (!candidates.includes(repoEnv)) candidates.push(repoEnv)
  }

  const files = []
  const applied = []
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue
    try {
      const parsed = parseEnv(fs.readFileSync(file, 'utf8'))
      applied.push(...applyEnv(target, parsed))
      files.push(file)
    } catch {
      /* ignore unreadable env file */
    }
  }
  return { files, applied }
}
