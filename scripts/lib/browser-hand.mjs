import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PY_PATH = path.join(HERE, 'browser-hand.py')

function binary() {
  return process.env.MAW_BROWSER_USE || 'browser-use'
}

/**
 * 调 browser-use 跑一次通用浏览器流程。
 * 结果由 Python 侧写入 resultPath；这里只负责进程与超时。
 */
export function runBrowserJob({ jobPath, resultPath, timeoutMs = 240000 }) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(binary(), [], {
        env: {
          ...process.env,
          MAW_JOB_PATH: jobPath,
          MAW_RESULT_PATH: resultPath,
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    } catch (err) {
      resolve({ ok: false, code: null, signal: null, timedOut: false, stdout: '', stderr: String(err), spawnError: true })
      return
    }

    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false

    const done = (payload) => {
      if (settled) return
      settled = true
      resolve(payload)
    }

    child.stdout.on('data', (chunk) => {
      stdout += chunk
      if (stdout.length > 8000) stdout = stdout.slice(-8000)
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk
      if (stderr.length > 8000) stderr = stderr.slice(-8000)
    })
    child.on('error', (err) => {
      done({
        ok: false,
        code: null,
        signal: null,
        timedOut,
        stdout,
        stderr: stderr + '\n' + String(err),
        spawnError: true,
      })
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      done({
        ok: code === 0 && fs.existsSync(resultPath),
        code,
        signal,
        timedOut,
        stdout,
        stderr,
      })
    })

    const timer = setTimeout(() => {
      timedOut = true
      try { child.kill('SIGKILL') } catch {}
    }, timeoutMs)

    try {
      child.stdin.end(fs.readFileSync(PY_PATH, 'utf8'))
    } catch (err) {
      clearTimeout(timer)
      try { child.kill('SIGKILL') } catch {}
      done({ ok: false, code: null, signal: null, timedOut, stdout, stderr: String(err) })
    }
  })
}
