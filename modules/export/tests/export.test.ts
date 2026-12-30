import { describe, expect, it } from 'bun:test'
import { crc32, createZipBytes, escapeCsvCell, serializeCsv, streamZip } from '../src/index'

describe('escapeCsvCell & serializeCsv', () => {
  it('neutralizes Excel formula-injection prefixes', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)")
    expect(escapeCsvCell('+123456')).toBe("'+123456")
    expect(escapeCsvCell('-2+3')).toBe("'-2+3")
    expect(escapeCsvCell('@cmd')).toBe("'@cmd")
    expect(escapeCsvCell('  =1+1')).toBe("'  =1+1")
    expect(escapeCsvCell('\t=1+1')).toBe("'\t=1+1")
  })

  it('quotes commas, quotes, and newlines per RFC 4180', () => {
    expect(escapeCsvCell('Acme, "KL"')).toBe('"Acme, ""KL"""')
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"')
    expect(escapeCsvCell(null)).toBe('')
    expect(escapeCsvCell(undefined)).toBe('')
    expect(escapeCsvCell(42)).toBe('42')
  })

  it('serializes header and rows with CRLF line endings', () => {
    const csv = serializeCsv(
      ['id', 'note'],
      [
        ['1', 'plain'],
        ['2', '=HYPERLINK("https://evil")'],
      ]
    )
    expect(csv).toBe('id,note\r\n1,plain\r\n2,"\'=HYPERLINK(""https://evil"")"\r\n')
  })
})

describe('streaming ZIP writer', () => {
  it('computes standard IEEE CRC-32', () => {
    const bytes = new TextEncoder().encode('123456789')
    expect(crc32(bytes)).toBe(0xcbf43926)
  })

  it('streams a valid ZIP readable by unzip with UTF-8 filenames', async () => {
    const stream = streamZip([
      { path: 'manifest.json', content: '{"format":1}\n' },
      { path: 'notes/价格.md', content: 'RM 120\n' },
    ])
    const response = new Response(stream)
    const bytes = new Uint8Array(await response.arrayBuffer())
    const syncBytes = createZipBytes([
      { path: 'manifest.json', content: '{"format":1}\n' },
      { path: 'notes/价格.md', content: 'RM 120\n' },
    ])
    expect(Array.from(bytes)).toEqual(Array.from(syncBytes))

    const view = new DataView(bytes.buffer)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50)
    expect(view.getUint16(bytes.length - 12, true)).toBe(2)
  })

  it('rejects path traversal and duplicate entries', () => {
    expect(() => createZipBytes([{ path: '../secret.txt', content: 'x' }])).toThrow(
      /Invalid zip entry path/
    )
    expect(() => createZipBytes([{ path: '/etc/passwd', content: 'x' }])).toThrow(
      /Invalid zip entry path/
    )
    expect(() =>
      createZipBytes([
        { path: 'a.txt', content: '1' },
        { path: 'a.txt', content: '2' },
      ])
    ).toThrow(/Duplicate zip entry path/)
  })
})
