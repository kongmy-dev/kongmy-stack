type LogStream = 'stdout' | 'stderr';

export function writeJsonLine(stream: LogStream, record: Record<string, unknown>): void {
  process[stream].write(`${JSON.stringify(record)}\n`);
}

export function logInfo(message: string, fields: Record<string, unknown> = {}): void {
  writeJsonLine('stdout', { level: 'info', message, ...fields });
}

export function logError(
  message: string,
  err: unknown,
  fields: Record<string, unknown> = {}
): void {
  writeJsonLine('stderr', {
    level: 'error',
    message,
    error: err instanceof Error ? err.message : String(err),
    ...fields
  });
}
