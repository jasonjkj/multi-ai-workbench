#!/usr/bin/env node
import { resolvePaths } from './lib/paths.mjs'
import { buildWorkorder, formatWorkorder, isSafeRunId } from './lib/failure.mjs'

const EXIT_OK = 0
const EXIT_USAGE = 2

function usage() {
  console.log('usage: maw failure <run_id> [--json]')
}

function parseArgs(argv) {
  const out = { runId: null, json: false, help: false }
  for (const arg of argv) {
    if (arg === '--json') out.json = true
    else if (arg === '--help' || arg === '-h') out.help = true
    else if (!out.runId && !arg.startsWith('-')) out.runId = arg
    else throw new Error(`unknown arg: ${arg}`)
  }
  return out
}

function main() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(String(err.message || err))
    usage()
    process.exit(EXIT_USAGE)
  }
  if (args.help || !args.runId) {
    usage()
    process.exit(args.help ? EXIT_OK : EXIT_USAGE)
  }
  if (!isSafeRunId(args.runId)) {
    console.error(`非法 run_id: ${args.runId}`)
    process.exit(EXIT_USAGE)
  }

  const paths = resolvePaths()
  const workorder = buildWorkorder(paths, args.runId)
  if (args.json) {
    console.log(JSON.stringify(workorder, null, 2))
  } else {
    console.log(formatWorkorder(workorder))
  }
  process.exit(workorder.found ? EXIT_OK : EXIT_USAGE)
}

main()
