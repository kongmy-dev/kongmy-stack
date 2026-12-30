# Export Module

Zero-dependency streaming ZIP writer and Excel-safe CSV serializer for tenant data exports.

## Usage

```ts
import { serializeCsv, streamZip, type ZipEntry } from '@kongmy-stack/export'

function* entries(): Generator<ZipEntry> {
  yield {
    path: 'invoices.csv',
    content: serializeCsv(['id', 'customer', 'formula'], [
      ['inv_1', 'Acme, Inc.', '=SUM(A1:A2)'],
    ]),
  }
}

const body = streamZip(entries())
return new Response(body, {
  headers: {
    'content-type': 'application/zip',
    'content-disposition': 'attachment; filename="export.zip"',
  },
})
```
