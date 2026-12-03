import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'

const SKIP_NAMES = new Set(['node_modules', '.git', '__pycache__', '.DS_Store'])

export function planInstall({ sourceRoot, targetHome, force = false, version = '0.1.0' }) {
  const actions = []

  for (const dir of ['sites', 'config']) {
    const from = path.join(sourceRoot, dir)
    if (fs.existsSync(from)) {
      actions.push({ type: 'copyDir', from, to: path.join(targetHome, dir), overwrite: !!force })
    }
  }

  const envFrom = path.join(sourceRoot, '.env.example')
  const envTo = path.join(targetHome, '.env')
  if (fs.existsSync(envFrom) && !fs.existsSync(envTo)) {
    actions.push({ type: 'copyFile', from: envFrom, to: envTo })
  } else {
    actions.push({
      type: 'skip',
      to: envTo,
      reason: fs.existsSync(envTo) ? '.env 已存在，保留' : '缺少 .env.example',
    })
  }

  actions.push({
    type: 'writeMarker',
    to: path.join(targetHome, 'maw.yaml'),
    content: {
      schema_version: 1,
      version,
      installed_at: new Date().toISOString(),
      source_root: sourceRoot,
    },
  })

  return { sourceRoot, targetHome, actions }
}

export function copyDirMerge(src, dst, { overwrite = false } = {}) {
  fs.mkdirSync(dst, { recursive: true })
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (SKIP_NAMES.has(ent.name)) continue
    const from = path.join(src, ent.name)
    const to = path.join(dst, ent.name)
    if (ent.isDirectory()) copyDirMerge(from, to, { overwrite })
    else if (overwrite || !fs.existsSync(to)) fs.copyFileSync(from, to)
  }
}

export function applyInstall(plan) {
  const done = []
  for (const action of plan.actions) {
    if (action.type === 'copyDir') {
      copyDirMerge(action.from, action.to, { overwrite: action.overwrite })
      done.push(action)
    } else if (action.type === 'copyFile') {
      fs.mkdirSync(path.dirname(action.to), { recursive: true })
      fs.copyFileSync(action.from, action.to)
      done.push(action)
    } else if (action.type === 'writeMarker') {
      fs.mkdirSync(path.dirname(action.to), { recursive: true })
      fs.writeFileSync(action.to, yaml.dump(action.content))
      done.push(action)
    }
  }
  return done
}
