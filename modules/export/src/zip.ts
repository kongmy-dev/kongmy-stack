export type ZipEntry = {
  readonly path: string
  readonly content: Uint8Array | string
  readonly modifiedAt?: Date
}

type CentralRecord = {
  readonly nameBytes: Uint8Array
  readonly crc: number
  readonly size: number
  readonly offset: number
  readonly dosTime: number
  readonly dosDate: number
}

const UTF8_FLAG = 0x0800
const LOCAL_HEADER_SIG = 0x04034b50
const CENTRAL_HEADER_SIG = 0x02014b50
const EOCD_SIG = 0x06054b50
const encoder = new TextEncoder()

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) {
    const byte = data[i] ?? 0
    const entry = CRC_TABLE[(crc ^ byte) & 0xff] ?? 0
    crc = entry ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function normalizeEntryPath(raw: string): string {
  const normalized = raw.replace(/\\/g, '/')
  if (
    normalized.length === 0 ||
    normalized.startsWith('/') ||
    normalized.endsWith('/') ||
    normalized.split('/').some((part: string) => part === '' || part === '.' || part === '..')
  ) {
    throw new Error(`Invalid zip entry path: ${raw}`)
  }
  return normalized
}

function toDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getUTCFullYear()) - 1980
  const month = date.getUTCMonth() + 1
  const day = date.getUTCDate()
  const hours = date.getUTCHours()
  const minutes = date.getUTCMinutes()
  const seconds = Math.floor(date.getUTCSeconds() / 2)
  return {
    dosTime: (hours << 11) | (minutes << 5) | seconds,
    dosDate: (year << 9) | (month << 5) | day,
  }
}

function buildLocalHeader(record: CentralRecord): Uint8Array {
  const header = new Uint8Array(30 + record.nameBytes.length)
  const view = new DataView(header.buffer)
  view.setUint32(0, LOCAL_HEADER_SIG, true)
  view.setUint16(4, 20, true)
  view.setUint16(6, UTF8_FLAG, true)
  view.setUint16(8, 0, true)
  view.setUint16(10, record.dosTime, true)
  view.setUint16(12, record.dosDate, true)
  view.setUint32(14, record.crc, true)
  view.setUint32(18, record.size, true)
  view.setUint32(22, record.size, true)
  view.setUint16(26, record.nameBytes.length, true)
  view.setUint16(28, 0, true)
  header.set(record.nameBytes, 30)
  return header
}

function buildCentralHeader(record: CentralRecord): Uint8Array {
  const header = new Uint8Array(46 + record.nameBytes.length)
  const view = new DataView(header.buffer)
  view.setUint32(0, CENTRAL_HEADER_SIG, true)
  view.setUint16(4, 20, true)
  view.setUint16(6, 20, true)
  view.setUint16(8, UTF8_FLAG, true)
  view.setUint16(10, 0, true)
  view.setUint16(12, record.dosTime, true)
  view.setUint16(14, record.dosDate, true)
  view.setUint32(16, record.crc, true)
  view.setUint32(20, record.size, true)
  view.setUint32(24, record.size, true)
  view.setUint16(28, record.nameBytes.length, true)
  view.setUint16(30, 0, true)
  view.setUint16(32, 0, true)
  view.setUint16(34, 0, true)
  view.setUint16(36, 0, true)
  view.setUint32(38, 0, true)
  view.setUint32(42, record.offset, true)
  header.set(record.nameBytes, 46)
  return header
}

function buildEndOfCentralDirectory(
  count: number,
  centralSize: number,
  centralOffset: number
): Uint8Array {
  const eocd = new Uint8Array(22)
  const view = new DataView(eocd.buffer)
  view.setUint32(0, EOCD_SIG, true)
  view.setUint16(4, 0, true)
  view.setUint16(6, 0, true)
  view.setUint16(8, count, true)
  view.setUint16(10, count, true)
  view.setUint32(12, centralSize, true)
  view.setUint32(16, centralOffset, true)
  view.setUint16(20, 0, true)
  return eocd
}

export function* zipChunks(entries: Iterable<ZipEntry>): Generator<Uint8Array, void> {
  const seen = new Set<string>()
  const records: CentralRecord[] = []
  let offset = 0

  for (const entry of entries) {
    const cleanPath = normalizeEntryPath(entry.path)
    if (seen.has(cleanPath)) {
      throw new Error(`Duplicate zip entry path: ${cleanPath}`)
    }
    seen.add(cleanPath)

    const nameBytes = encoder.encode(cleanPath)
    const data = typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content
    const { dosTime, dosDate } = toDosDateTime(entry.modifiedAt ?? new Date(0))
    const record: CentralRecord = {
      nameBytes,
      crc: crc32(data),
      size: data.length,
      offset,
      dosTime,
      dosDate,
    }
    const local = buildLocalHeader(record)
    yield local
    offset += local.length
    if (data.length > 0) {
      yield data
      offset += data.length
    }
    records.push(record)
  }

  const centralOffset = offset
  let centralSize = 0
  for (const record of records) {
    const central = buildCentralHeader(record)
    yield central
    centralSize += central.length
  }
  yield buildEndOfCentralDirectory(records.length, centralSize, centralOffset)
}

export function streamZip(entries: Iterable<ZipEntry>): ReadableStream<Uint8Array> {
  const iterator = zipChunks(entries)
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = iterator.next()
      if (next.done) {
        controller.close()
        return
      }
      controller.enqueue(next.value)
    },
  })
}

export function createZipBytes(entries: Iterable<ZipEntry>): Uint8Array {
  const chunks = [...zipChunks(entries)]
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const out = new Uint8Array(total)
  let pos = 0
  for (const chunk of chunks) {
    out.set(chunk, pos)
    pos += chunk.length
  }
  return out
}
