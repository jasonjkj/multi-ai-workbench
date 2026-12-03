import http from 'node:http'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import { resolvePaths } from '../scripts/lib/paths.mjs'
import { loadEnvFiles } from '../scripts/lib/env.mjs'
import { listAsks, getAsk, evidencePath } from './lib/asks.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC = path.join(__dirname, 'public')
const PORT = Number(process.env.WORKBENCH_PORT || 8799)

function deepMerge(a, b) {
  if (!b || typeof b !== 'object') return a
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) {
    if (
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      a?.[k] &&
      typeof a[k] === 'object' &&
      !Array.isArray(a[k])
    ) {
      out[k] = deepMerge(a[k], v)
    } else {
      out[k] = v
    }
  }
  return out
}

async function loadConfig(paths) {
  const basePath = path.join(paths.configDir, 'media-run.yaml')
  const localPath = path.join(paths.configDir, 'media-run.local.yaml')
  let cfg = {}
  if (fs.existsSync(basePath)) cfg = yaml.load(await fsp.readFile(basePath, 'utf8')) || {}
  if (fs.existsSync(localPath)) {
    cfg = deepMerge(cfg, yaml.load(await fsp.readFile(localPath, 'utf8')) || {})
  }
  return cfg
}

/** 从 sites/<site>/site.yaml 读能力；未装包的目录站标为 unmapped */
async function loadSiteCapabilities(paths) {
  const sitesDir = paths.sitesDir
  const catalogPath = path.join(paths.templatesDir, 'sites-catalog.yaml')
  const byId = new Map()

  if (fs.existsSync(catalogPath)) {
    const catalog = yaml.load(await fsp.readFile(catalogPath, 'utf8')) || {}
    for (const s of catalog.sites || []) {
      if (!s?.site_id) continue
      byId.set(s.site_id, {
        site_id: s.site_id,
        display_name: s.display_name || s.site_id,
        priority: s.priority || '',
        mapped: false,
        gen_image: false,
        gen_video: false,
        gen_music: false,
        gen_tts: false,
        reason: '尚未安装站点包 sites/' + s.site_id + '/site.yaml',
      })
    }
  }

  if (fs.existsSync(sitesDir)) {
    const dirs = (await fsp.readdir(sitesDir, { withFileTypes: true })).filter(
      (d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'),
    )
    for (const d of dirs) {
      const siteYaml = path.join(sitesDir, d.name, 'site.yaml')
      if (!fs.existsSync(siteYaml)) continue
      try {
        const doc = yaml.load(await fsp.readFile(siteYaml, 'utf8')) || {}
        const id = doc?.meta?.site_id || d.name
        const caps = doc.capabilities || {}
        const controls = doc.controls || {}
        const presenceOf = (key) =>
          controls[key]?.presence || (caps[key] === true ? 'required' : 'absent')
        // 能力卡优先；无卡时按 presence 推断（optional 也算入口存在）
        const capOn = (key) => {
          if (typeof caps[key] === 'boolean') return caps[key]
          return ['required', 'optional'].includes(presenceOf(key))
        }
        const gi = controls.gen_image || {}
        const presence = presenceOf('gen_image')
        const supported = capOn('gen_image')
        const prev = byId.get(id) || {
          site_id: id,
          display_name: doc?.meta?.display_name || id,
          priority: 'P0',
        }
        let reason = ''
        if (!supported) {
          reason =
            gi.label ||
            gi.how_to_find ||
            (presence === 'absent' ? '未见独立生图入口' : 'capabilities.gen_image=false')
        }
        byId.set(id, {
          ...prev,
          display_name: doc?.meta?.display_name || prev.display_name || id,
          mapped: true,
          gen_image: !!supported,
          gen_video: !!capOn('gen_video'),
          gen_music: !!capOn('gen_music'),
          gen_tts: !!capOn('gen_tts'),
          presence,
          reason,
        })
      } catch {
        /* skip bad package */
      }
    }
  }

  return [...byId.values()].sort((a, b) => {
    const order = { P0: 0, P1: 1, P2: 2 }
    const d = (order[a.priority] ?? 9) - (order[b.priority] ?? 9)
    if (d !== 0) return d
    return String(a.site_id).localeCompare(String(b.site_id))
  })
}

function resolveOutputDir(cfg, paths) {
  const raw = cfg?.output?.dir
  if (raw && String(raw).trim()) {
    const p = String(raw).trim()
    // 相对路径以运行时根为准：开发模式等于仓根，安装模式落在 MAW_HOME
    return path.isAbsolute(p) ? p : path.resolve(paths.mawHome, p)
  }
  const envName = cfg?.output?.dir_env || 'MEDIA_GEN_DOWNLOAD_DIR'
  const fromEnv = process.env[envName]
  if (fromEnv && String(fromEnv).trim()) {
    const p = String(fromEnv).trim()
    return path.isAbsolute(p) ? p : path.resolve(paths.mawHome, p)
  }
  return paths.artifactsDir
}

function displayPath(root, p) {
  const rel = path.relative(root, p)
  return !rel || rel.startsWith('..') ? p : rel
}

function safeJoin(root, rel) {
  const resolved = path.resolve(root, rel)
  const rootNorm = path.resolve(root) + path.sep
  if (resolved !== path.resolve(root) && !resolved.startsWith(rootNorm)) {
    const err = new Error('path escapes output.dir')
    err.status = 400
    throw err
  }
  return resolved
}

async function listRuns(outputDir) {
  if (!fs.existsSync(outputDir)) return []
  const entries = await fsp.readdir(outputDir, { withFileTypes: true })
  const runs = []
  for (const ent of entries) {
    if (!ent.isDirectory() || ent.name.startsWith('_') || ent.name.startsWith('.')) continue
    const runDir = path.join(outputDir, ent.name)
    const manifestPath = path.join(runDir, 'manifest.yaml')
    let manifest = null
    if (fs.existsSync(manifestPath)) {
      try {
        manifest = yaml.load(await fsp.readFile(manifestPath, 'utf8'))
      } catch {
        manifest = null
      }
    }
    const results = Array.isArray(manifest?.results) ? manifest.results : []
    const media = []
    if (results.length) {
      for (const r of results) {
        if (!r?.path) continue
        const abs = safeJoin(runDir, r.path)
        if (!fs.existsSync(abs)) continue
        media.push({
          site_id: r.site_id,
          kind: r.kind || 'image',
          status: r.status || 'unknown',
          path: r.path,
          url: `/media/${encodeURIComponent(ent.name)}/${r.path
            .split('/')
            .map(encodeURIComponent)
            .join('/')}`,
          notes: r.notes || '',
          bytes: r.bytes,
        })
      }
    } else {
      const sites = await fsp.readdir(runDir, { withFileTypes: true })
      for (const s of sites) {
        if (!s.isDirectory()) continue
        const files = await fsp.readdir(path.join(runDir, s.name))
        for (const f of files) {
          if (!/\.(png|jpe?g|webp|gif|mp4|webm|mp3|wav)$/i.test(f)) continue
          media.push({
            site_id: s.name,
            kind: /\.(mp4|webm)$/i.test(f)
              ? 'video'
              : /\.(mp3|wav)$/i.test(f)
                ? 'music'
                : 'image',
            status: 'success',
            path: `${s.name}/${f}`,
            url: `/media/${encodeURIComponent(ent.name)}/${encodeURIComponent(s.name)}/${encodeURIComponent(f)}`,
            notes: '',
          })
        }
      }
    }
    runs.push({
      run_id: manifest?.run_id || ent.name,
      dir: ent.name,
      prompt: manifest?.prompt || '',
      kinds: manifest?.kinds || [],
      sites: manifest?.sites || [...new Set(media.map((m) => m.site_id))],
      created_at: manifest?.created_at || null,
      media,
      result_count: media.length,
    })
  }
  runs.sort((a, b) => String(b.run_id).localeCompare(String(a.run_id)))
  return runs
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify(data))
}

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase()
  return (
    {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.json': 'application/json; charset=utf-8',
      '.woff2': 'font/woff2',
    }[ext] || 'application/octet-stream'
  )
}

async function handleApi(res, url, outputDir, cfg, paths) {
  if (url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true })
    return true
  }
  if (url.pathname === '/api/meta') {
    const catalog = await loadSiteCapabilities(paths)
    const preferred = cfg?.run?.sites || []
    const imageable = catalog.filter((s) => s.gen_image).map((s) => s.site_id)
    // 跑任务默认站：config ∩ 支持生图；完整列表给 UI 灰显
    const sites = preferred.length
      ? preferred.filter((id) => imageable.includes(id))
      : imageable
    sendJson(res, 200, {
      output_dir: outputDir,
      output_dir_display: displayPath(paths.mawHome, outputDir),
      sites,
      sites_all: catalog,
      kinds: cfg?.run?.kinds || ['image'],
      prompt_default: cfg?.run?.prompt || '',
      layout: cfg?.output?.layout || '{run_id}/{site_id}/{kind}_{nn}{ext}',
      unsupported_policy: 'gray', // UI：不支持变灰不可点，仍展示原因
    })
    return true
  }
  if (url.pathname === '/api/runs') {
    sendJson(res, 200, { runs: await listRuns(outputDir) })
    return true
  }
  if (url.pathname === '/api/asks') {
    sendJson(res, 200, { asks: listAsks(paths) })
    return true
  }
  if (url.pathname.startsWith('/api/asks/')) {
    const runId = decodeURIComponent(url.pathname.slice('/api/asks/'.length))
    const detail = getAsk(paths, runId)
    sendJson(res, detail.found ? 200 : 404, detail)
    return true
  }
  return false
}

async function handleMedia(res, url, outputDir) {
  if (!url.pathname.startsWith('/media/')) return false
  const rel = decodeURIComponent(url.pathname.slice('/media/'.length))
  try {
    const abs = safeJoin(outputDir, rel)
    const st = await fsp.stat(abs)
    if (!st.isFile()) {
      sendJson(res, 404, { error: 'not a file' })
      return true
    }
    res.writeHead(200, {
      'Content-Type': contentType(abs),
      'Cache-Control': 'private, max-age=60',
      'Content-Length': st.size,
    })
    fs.createReadStream(abs).pipe(res)
  } catch (e) {
    sendJson(res, e.status || 404, { error: e.message || 'not found' })
  }
  return true
}

async function handleAskEvidence(res, url, paths) {
  if (!url.pathname.startsWith('/ask-evidence/')) return false
  const rest = decodeURIComponent(url.pathname.slice('/ask-evidence/'.length))
  const slash = rest.indexOf('/')
  if (slash <= 0) {
    sendJson(res, 404, { error: 'not found' })
    return true
  }
  const runId = rest.slice(0, slash)
  const file = rest.slice(slash + 1)
  const abs = evidencePath(paths, runId, file)
  if (!abs) {
    sendJson(res, 404, { error: 'not found' })
    return true
  }
  try {
    const st = await fsp.stat(abs)
    res.writeHead(200, {
      'Content-Type': contentType(abs),
      'Cache-Control': 'private, max-age=60',
      'Content-Length': st.size,
    })
    fs.createReadStream(abs).pipe(res)
  } catch (e) {
    sendJson(res, 404, { error: 'not found' })
  }
  return true
}

async function handlePublic(res, url) {
  let rel = url.pathname === '/' ? '/index.html' : url.pathname
  if (rel.includes('..')) {
    sendJson(res, 400, { error: 'bad path' })
    return true
  }
  const file = path.join(PUBLIC, rel)
  if (!file.startsWith(PUBLIC)) {
    sendJson(res, 400, { error: 'bad path' })
    return true
  }
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return false
  res.writeHead(200, { 'Content-Type': contentType(file) })
  fs.createReadStream(file).pipe(res)
  return true
}

async function main() {
  const paths = resolvePaths()
  loadEnvFiles(paths)
  const cfg = await loadConfig(paths)
  const outputDir = resolveOutputDir(cfg, paths)
  await fsp.mkdir(outputDir, { recursive: true })

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`)
      if (url.pathname.startsWith('/api')) {
        if (await handleApi(res, url, outputDir, cfg, paths)) return
        sendJson(res, 404, { error: 'api not found' })
        return
      }
      if (await handleAskEvidence(res, url, paths)) return
      if (await handleMedia(res, url, outputDir)) return
      if (await handlePublic(res, url)) return
      sendJson(res, 404, { error: 'not found' })
    } catch (e) {
      console.error(e)
      if (!res.headersSent) sendJson(res, 500, { error: String(e?.message || e) })
    }
  })

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`workbench  http://127.0.0.1:${PORT}`)
    console.log(`mode       ${paths.mode} (${paths.mawHome})`)
    console.log(`output.dir ${outputDir}`)
  })
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
