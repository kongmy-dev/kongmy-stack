import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import ts from 'typescript'

const WEB_SRC = resolve(import.meta.dir, '..')
const IGNORED_DIRS = new Set(['__tests__', 'paraglide', 'generated', 'ui'])
const ALLOWLIST = new Set(['kongmy-stack', 'KONGMY'])
const VISIBLE_ATTRIBUTE = /^(?:title|alt|placeholder|aria-label|aria-description|label|\w+Label)$/
const LETTER = /\p{Ll}|\p{Script=Han}/u
const WORD_CHAR = /\p{L}/u

function collectSourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(full))
    } else if (entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx')) {
      files.push(full)
    }
  }
  return files
}

function isUserVisibleText(raw: string): boolean {
  const text = raw.trim()
  if (!text || ALLOWLIST.has(text)) return false
  if (!WORD_CHAR.test(text) || !LETTER.test(text)) return false
  if (!text.includes(' ') && text === text.toLowerCase() && !/\p{Script=Han}/u.test(text)) {
    return false
  }
  return true
}

function isInsideError(node: ts.Node): boolean {
  let cur: ts.Node | undefined = node
  while (cur) {
    if (ts.isNewExpression(cur) && cur.expression.getText().endsWith('Error')) return true
    cur = cur.parent
  }
  return false
}

function isCompared(node: ts.Node): boolean {
  return (
    ts.isBinaryExpression(node.parent) &&
    (node.parent.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken ||
      node.parent.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken)
  )
}

function enclosingJsxAttributeName(node: ts.Node): string | undefined {
  let cur: ts.Node | undefined = node.parent
  while (cur) {
    if (ts.isJsxAttribute(cur)) return cur.name.getText()
    if (ts.isJsxElement(cur) || ts.isStatement(cur)) return undefined
    cur = cur.parent
  }
  return undefined
}

function scanTsxSource(filePath: string, sourceText: string): string[] {
  const sf = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  )
  const violations: string[] = []

  const record = (node: ts.Node, kind: string, text: string) => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
    violations.push(`${filePath}:${line + 1}: [${kind}] ${text.trim()}`)
  }

  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node) && isUserVisibleText(node.getText(sf))) {
      record(node, 'jsx-text', node.getText(sf))
    } else if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      !isInsideError(node) &&
      !isCompared(node)
    ) {
      const attr = enclosingJsxAttributeName(node)
      if (attr && VISIBLE_ATTRIBUTE.test(attr) && isUserVisibleText(node.text)) {
        record(node, `attr:${attr}`, node.text)
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sf)
  return violations
}

describe('Hardcoded strings AST gate', () => {
  test('catches planted hardcoded JSX text and visible attributes', () => {
    const planted = `
      export function Demo() {
        return (
          <section aria-label="Invoice Summary">
            <h1>Invoice Total</h1>
            <button title="Save Draft">Create</button>
          </section>
        )
      }
    `
    const found = scanTsxSource('planted.tsx', planted)
    expect(found.length).toBe(4)
    expect(found.some(v => v.includes('Invoice Total'))).toBe(true)
    expect(found.some(v => v.includes('Create'))).toBe(true)
    expect(found.some(v => v.includes('attr:title'))).toBe(true)
    expect(found.some(v => v.includes('attr:aria-label'))).toBe(true)
  })

  test('ignores brand allowlist, technical attributes, and Error messages', () => {
    const clean = `
      export function Demo({ label }: { label: string }) {
        if (label === 'Draft') throw new Error('Invoice not found')
        return <div className="flex gap-2"><span>kongmy-stack</span>{label}</div>
      }
    `
    expect(scanTsxSource('clean.tsx', clean)).toEqual([])
  })

  test('all web TSX files contain no hardcoded user-facing text', () => {
    const files = collectSourceFiles(WEB_SRC)
    expect(files.length).toBeGreaterThan(0)
    const violations = files.flatMap(file => scanTsxSource(file, readFileSync(file, 'utf-8')))
    expect(violations).toEqual([])
  })
})
