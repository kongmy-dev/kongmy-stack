import { afterEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { extractTargetFile, runBiomeOnFile } from './edit-hook.ts'

const SKELETON_ROOT = path.resolve(import.meta.dir, '..')
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('edit-hook', () => {
  it('extracts checked source files and ignores markdown or missing files', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'edit-hook-'))
    tempDirs.push(dir)
    const tsFile = path.join(dir, 'sample.ts')
    const mdFile = path.join(dir, 'notes.md')
    writeFileSync(tsFile, 'export const x = 1\n')
    writeFileSync(mdFile, '# notes\n')

    expect(extractTargetFile(JSON.stringify({ tool_input: { file_path: tsFile } }))).toBe(tsFile)
    expect(extractTargetFile(JSON.stringify({ tool_input: { file_path: mdFile } }))).toBeNull()
    expect(
      extractTargetFile(JSON.stringify({ tool_input: { file_path: '/no/such.ts' } }))
    ).toBeNull()
    expect(extractTargetFile('not-json')).toBeNull()
  })

  it('passes on a clean file and fails on a planted Biome violation', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'edit-hook-'))
    tempDirs.push(dir)
    const cleanFile = path.join(dir, 'clean.ts')
    const badFile = path.join(dir, 'bad.ts')
    writeFileSync(cleanFile, 'export const value = 42\n')
    writeFileSync(badFile, 'export const bad: any = 1;\n')

    expect(runBiomeOnFile(cleanFile, SKELETON_ROOT).ok).toBe(true)
    const bad = runBiomeOnFile(badFile, SKELETON_ROOT)
    expect(bad.ok).toBe(false)
    expect(bad.output).toContain('noExplicitAny')
  })
})
