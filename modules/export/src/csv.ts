export type CsvCell = string | number | boolean | null | undefined

const FORMULA_TRIGGER = /^[\t\r ]*[=+\-@\t\r]/
const NEEDS_QUOTES = /[",\r\n]/

export function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return ''
  const raw = String(value)
  const neutralized = FORMULA_TRIGGER.test(raw) ? `'${raw}` : raw
  if (!NEEDS_QUOTES.test(neutralized)) return neutralized
  return `"${neutralized.replace(/"/g, '""')}"`
}

export function serializeCsv(
  headers: readonly string[],
  rows: Iterable<readonly CsvCell[]>
): string {
  const lines: string[] = [headers.map(escapeCsvCell).join(',')]
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','))
  }
  return `${lines.join('\r\n')}\r\n`
}
