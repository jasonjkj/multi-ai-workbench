#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { resolvePaths } from './lib/paths.mjs'

const CAPS = ['ask', 'gen_image', 'gen_video', 'gen_music', 'gen_tts']
const ALIAS = {
  ask: 'ask',
  image: 'gen_image',
  video: 'gen_video',
  music: 'gen_music',
  tts: 'gen_tts',
  gen_image: 'gen_image',
  gen_video: 'gen_video',
  gen_music: 'gen_music',
  gen_tts: 'gen_tts',
}

function parseArgs(argv) {
  const out = { capability: null, json: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--json') out.json = true
    else if (arg === '--help' || arg === '-h') out.help = true
    else if (arg === '--capability' || arg === '-c') out.capability = ALIAS[argv[++i]] || null
    else throw new Error(`unknown arg: ${arg}`)
  }
  return out
}

function loadSites(paths) {
  if (!fs.existsSync(paths.sitesDir)) return []
  const sites = []
  for (const ent of fs.readdirSync(paths.sitesDir, { withFileTypes: true })) {
    if (!ent.isDirectory() || ent.name.startsWith('_') || ent.name.startsWith('.')) continue
    const pkgDir = path.join(paths.sitesDir, ent.name)
    const siteYaml = path.join(pkgDir, 'site.yaml')
    if (!fs.existsSync(siteYaml)) continue
    try {
      const doc = yaml.load(fs.readFileSync(siteYaml, 'utf8')) || {}
      const caps = {}
      for (const key of CAPS) caps[key] = doc.capabilities?.[key] === true
      sites.push({
        site_id: doc.meta?.site_id || ent.name,
        display_name: doc.meta?.display_name || ent.name,
        map_version: doc.meta?.map_version ?? null,
        entry_url: doc.site?.entry_url || '',
        auth_mode: doc.auth?.mode || '',
        capabilities: caps,
        dir: path.relative(paths.mawHome, pkgDir).split(path.sep).join('/'),
      })
    } catch (err) {
      console.error(`skip ${ent.name}: ${String(err.message || err).slice(0, 120)}`)
    }
  }
  return sites.sort((a, b) => a.site_id.localeCompare(b.site_id))
}

function main() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(String(err.message || err))
    process.exit(2)
  }
  if (args.help) {
    console.log('usage: maw sites [--capability ask|image|video|music|tts] [--json]')
    return
  }

  const paths = resolvePaths()
  let sites = loadSites(paths)
  if (args.capability) sites = sites.filter((s) => s.capabilities[args.capability])

  if (args.json) {
    console.log(JSON.stringify({ maw_home: paths.mawHome, capability: args.capability, sites }, null, 2))
    return
  }

  if (!sites.length) {
    console.log('没有匹配的站点包')
    return
  }
  for (const s of sites) {
    const capText = CAPS.filter((k) => s.capabilities[k]).join(',')
    console.log(`${s.site_id}\t${s.display_name}\tv${s.map_version ?? '-'}\t${capText}\t${s.dir}`)
  }
}

main()
