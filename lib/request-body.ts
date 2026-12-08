import { AppError } from './server';

/** Count bytes while reading: Content-Length is only an optional early check. */
export async function readJsonObject(request: Request, maxBytes = 96 * 1024): Promise<Record<string, any>> {
  const length = request.headers.get('content-length');
  if (length !== null && /^\d+$/.test(length) && Number(length) > maxBytes) {
    void request.body?.cancel().catch(() => {});
    throw new AppError('Request is too large.', 413);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new AppError('A JSON object is required.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new AppError('Request is too large.', 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new AppError('Invalid JSON request.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('A JSON object is required.');
  }
  return body as Record<string, any>;
}
