// Locks the five manual demo sets of README's 手动体验 gen:colors section to
// the outcomes README promises: each set is copied to a temp dir and run
// through the real script as a subprocess — the committed files are never
// touched, so a run cannot leave the repo mid-demo. Sets 1/4/5 run with the
// API keys stripped from the environment to prove they stay offline; sets 2/3
// take the real drift path against the live LLM (no mock — that path is the
// point of those sets) and skip when no key is configured.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { expect, test } from 'vitest'
import { load } from 'js-yaml'

const script = fileURLToPath(new URL('./assign-colors.mjs', import.meta.url))
const set = (name) => fileURLToPath(new URL(`./config-gen-color/${name}`, import.meta.url))

// Same key resolution as makeLlm (env first, then spike/.env), only to decide
// whether the two real-LLM sets can run; the subprocess re-resolves on its own.
const dotEnvPath = fileURLToPath(new URL('../.env', import.meta.url))
const dotEnv = existsSync(dotEnvPath) ? parseEnv(readFileSync(dotEnvPath, 'utf8')) : {}
const apiKey =
  process.env.LLM_API_KEY ?? process.env.DEEPSEEK_API_KEY ?? dotEnv.LLM_API_KEY ?? dotEnv.DEEPSEEK_API_KEY

const bytesNow = (dir) =>
  Object.fromEntries(readdirSync(dir).map((file) => [file, readFileSync(join(dir, file), 'utf8')]))

// First-seen deduplicated signal union of a set's signal-type.yaml.
const union = (dir) => {
  const words = []
  for (const { signals } of load(readFileSync(join(dir, 'signal-type.yaml'), 'utf8'))) {
    for (const word of signals) if (!words.includes(word)) words.push(word)
  }
  return words
}

// After a regenerate, color.yaml's word lists are exactly the signal union.
const expectUnionAssigned = (dir) => {
  const assigned = load(readFileSync(join(dir, 'color.yaml'), 'utf8')).flatMap((entry) => entry.words)
  expect([...assigned].sort()).toEqual(union(dir).sort())
}

function runSet(name, { offline = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'config-gen-color-'))
  cpSync(set(name), dir, { recursive: true })
  const before = bytesNow(dir)
  const env = { ...process.env }
  if (offline) {
    delete env.LLM_API_KEY
    delete env.DEEPSEEK_API_KEY
  }
  const run = spawnSync(process.execPath, [script, dir], { encoding: 'utf8', env })
  return { dir, before, run }
}

test('set 1 current backup: offline, zero LLM calls, both files byte-unchanged', () => {
  const { dir, before, run } = runSet('1-current-backup', { offline: true })
  try {
    expect(run.status).toBe(0)
    expect(run.stdout).toContain('colors: assigned 0 new word(s), pruned 0 stale word(s)')
    expect(run.stdout).toContain('colors: backup current')
    expect(bytesNow(dir)).toEqual(before)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 5 sequential live calls (one per word) — needs the timeout headroom.
test.skipIf(!apiKey)('set 2 drifted backup: full re-ask of all 5 words against the real LLM', { timeout: 240_000 }, () => {
  const { dir, run } = runSet('2-drifted-backup')
  try {
    expect(run.status).toBe(0)
    expect(run.stdout).toContain('colors: regenerated 5 word(s) under current rubric')
    expect(run.stdout).toContain('colors: backup refreshed')
    expectUnionAssigned(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test.skipIf(!apiKey)('set 3 no backup: full regenerate against the real LLM, backup written', { timeout: 240_000 }, () => {
  const { dir, run } = runSet('3-no-backup')
  try {
    expect(run.status).toBe(0)
    expect(run.stdout).toContain('colors: regenerated 5 word(s) under current rubric')
    expect(run.stdout).toContain('colors: backup written')
    expectUnionAssigned(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('set 4 duplicate word: named error, exit 1 before any write despite the current backup', () => {
  const { dir, before, run } = runSet('4', { offline: true })
  try {
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('Error: duplicate word 多 in color class long')
    // The set ships a current backup on purpose: a duplicate is a validation
    // error, not a drift condition, so nothing may be written.
    expect(bytesNow(dir)).toEqual(before)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('set 5 duplicate signal word: named error, exit 1 before any write, files untouched', () => {
  const { dir, before, run } = runSet('5', { offline: true })
  try {
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('Error: duplicate signal word 多 for signal type 2')
    expect(bytesNow(dir)).toEqual(before)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
