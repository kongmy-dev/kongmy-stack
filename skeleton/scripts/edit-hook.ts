#!/usr/bin/env bun
import { existsSync } from 'node:fs'
import path from 'node:path'

const CHECKED_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.json'])

export type HookInput = {
  readonly tool_input?: {
    readonly file_path?: string
  }
}

export type HookResult = {
  readonly ok: boolean
  readonly output: string
}

export function extractTargetFile(rawJson: string): string | null {
  try {
    const parsed = JSON.parse(rawJson) as HookInput
    const filePath = parsed.tool_input?.file_path
    if (typeof filePath !== 'string' || filePath.length === 0) return null
    if (!CHECKED_EXTENSIONS.has(path.extname(filePath))) return null
    return existsSync(filePath) ? filePath : null
  } catch {
    return null
  }
}

export function runBiomeOnFile(filePath: string, cwd = process.cwd()): HookResult {
  const biome = path.join(cwd, 'node_modules', '.bin', 'biome')
  if (!existsSync(biome)) {
    return { ok: false, output: `biome binary not found at ${biome}; run bun install` }
  }
  const proc = Bun.spawnSync([biome, 'check', filePath], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const output = `${proc.stdout.toString()}${proc.stderr.toString()}`.trim()
  return { ok: proc.exitCode === 0, output }
}

if (import.meta.main) {
  const raw = await Bun.stdin.text()
  const target = extractTargetFile(raw)
  if (!target) process.exit(0)
  const result = runBiomeOnFile(target)
  if (!result.ok) {
    console.error(result.output)
    process.exit(2)
  }
}
