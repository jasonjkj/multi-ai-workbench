import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

/**
 * 运行时根解析（唯一规则）：
 * 1. 显式 MAW_HOME → 用它
 * 2. 否则 ~/.multi-ai-workbench/maw.yaml 存在 → 用它（已安装）
 * 3. 否则 → 仓库根（开发模式）
 */
export function resolvePaths(env = process.env) {
  const home = os.homedir()
  const installedHome = path.join(home, '.multi-ai-workbench')
  const explicit = String(env.MAW_HOME || '').trim()

  let mawHome
  let mode
  if (explicit) {
    mawHome = path.resolve(explicit)
    mode = 'env'
  } else if (fs.existsSync(path.join(installedHome, 'maw.yaml'))) {
    mawHome = installedHome
    mode = 'installed'
  } else {
    mawHome = REPO_ROOT
    mode = 'dev'
  }

  return {
    repoRoot: REPO_ROOT,
    mawHome,
    mode,
    sitesDir: path.join(mawHome, 'sites'),
    configDir: path.join(mawHome, 'config'),
    artifactsDir: path.join(mawHome, 'artifacts'),
    logsDir: path.join(mawHome, 'logs'),
    envFile: path.join(mawHome, '.env'),
    templatesDir: path.join(REPO_ROOT, 'templates'),
  }
}

function main() {
  const args = process.argv.slice(2)
  const paths = resolvePaths()
  if (args.includes('--json')) {
    console.log(JSON.stringify(paths, null, 2))
    return
  }
  console.log(`mode:         ${paths.mode}`)
  console.log(`repoRoot:     ${paths.repoRoot}`)
  console.log(`mawHome:      ${paths.mawHome}`)
  console.log(`sitesDir:     ${paths.sitesDir}`)
  console.log(`configDir:    ${paths.configDir}`)
  console.log(`artifactsDir: ${paths.artifactsDir}`)
  console.log(`templatesDir: ${paths.templatesDir}`)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main()
