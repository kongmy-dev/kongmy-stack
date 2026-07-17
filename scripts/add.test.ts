import { describe, expect, test } from 'bun:test'
import { coveredByWorkspaces, insertWorkspaceEntry } from './add'

/**
 * add.ts is how every consumer gets code out of this repo, and it had no tests. The gate that
 * exists — fresh-clone-check — vendors into a copy of skeleton and then runs `ci`, which is the
 * exact condition that reproduces the bug below. It stayed green for two waves because bun
 * tolerates a redundant workspace entry, so nothing ever asserted on what add.ts wrote. Running a
 * thing is not testing it.
 */

describe('coveredByWorkspaces', () => {
  test('the near-universal packages/* already covers a vendored module', () => {
    // The reported bug: exact-string includes() missed this and appended a redundant literal.
    // This is skeleton's own manifest, so this repo shipped the bug to itself.
    expect(coveredByWorkspaces(['packages/*', 'apps/*'], 'packages/agentic')).toBe(true)
  })

  test('an exact literal counts as covered, so re-vendoring stays idempotent', () => {
    expect(coveredByWorkspaces(['packages/events'], 'packages/events')).toBe(true)
  })

  test('packages/** covers nested paths a single star would not', () => {
    expect(coveredByWorkspaces(['packages/**'], 'packages/events')).toBe(true)
    expect(coveredByWorkspaces(['packages/**'], 'packages/scoped/events')).toBe(true)
  })

  test('a single star does not reach into a nested path', () => {
    expect(coveredByWorkspaces(['packages/*'], 'packages/scoped/events')).toBe(false)
  })

  test('a glob over a sibling directory covers nothing here', () => {
    expect(coveredByWorkspaces(['apps/*'], 'packages/events')).toBe(false)
  })

  test('an unrelated prefix does not match on string overlap alone', () => {
    // "packages-legacy/" starts with neither "packages/" nor vice versa; guard against a
    // startsWith() written against the bare directory name instead of the trailing slash.
    expect(coveredByWorkspaces(['packages-legacy/*'], 'packages/events')).toBe(false)
  })

  test('an empty workspaces array covers nothing', () => {
    expect(coveredByWorkspaces([], 'packages/events')).toBe(false)
  })
})

describe('insertWorkspaceEntry', () => {
  test('a collapsed array stays collapsed — skeleton format-checks this file', () => {
    const src = '{\n  "workspaces": ["packages/*", "apps/*"]\n}\n'
    expect(insertWorkspaceEntry(src, 'packages/events')).toBe(
      '{\n  "workspaces": ["packages/*", "apps/*", "packages/events"]\n}\n'
    )
  })

  test('a multi-line array keeps its own indent rather than ours', () => {
    const src = '{\n  "workspaces": [\n    "packages/*"\n  ]\n}\n'
    expect(insertWorkspaceEntry(src, 'packages/events')).toBe(
      '{\n  "workspaces": [\n    "packages/*",\n    "packages/events"\n  ]\n}\n'
    )
  })

  test('the rest of the file survives byte-for-byte', () => {
    // The consumer owns this file. A whole-file JSON.stringify rewrite imposed our style on their
    // repo and handed them a red CI on a line they never wrote.
    const src = '{\n  "name": "x",\n  "workspaces": ["packages/*"],\n  "scripts": {"ci": "bun x"}\n}\n'
    const out = insertWorkspaceEntry(src, 'packages/events')!
    expect(out).toContain('"scripts": {"ci": "bun x"}')
    expect(out).toContain('"workspaces": ["packages/*", "packages/events"]')
  })

  test('an entry containing $& is inserted literally, not as a replacement pattern', () => {
    // String.replace() expands $& in the replacement; the source passes a function to stop that.
    const out = insertWorkspaceEntry('{"workspaces": ["apps/*"]}', 'packages/a$&b')
    expect(out).toBe('{"workspaces": ["apps/*", "packages/a$&b"]}')
  })

  test('no workspaces array to splice returns null so the caller can fall back', () => {
    expect(insertWorkspaceEntry('{"name": "x"}', 'packages/events')).toBeNull()
  })
})
