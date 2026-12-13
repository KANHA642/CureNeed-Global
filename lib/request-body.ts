import { AppError } from './server';

/** Count bytes while reading: Content-Length is only an optional early check. */
export async function readBytes(request: Request, maxBytes: number) {
  const length = request.headers.get('content-length');
  if (length !== null && /^\d+$/.test(length) && Number(length) > maxBytes) {
    void request.body?.cancel().catch(() => {});
    throw new AppError('Request is too large.', 413);
  }
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);
  let bytes = new Uint8Array(0);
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
      // Bound memory even if the sender splits the body into tiny chunks.
      if (size > bytes.length) {
        const next = new Uint8Array(Math.min(maxBytes, Math.max(size, 4096, bytes.length * 2)));
        next.set(bytes);
        bytes = next;
      }
      bytes.set(value, size - value.byteLength);
    }
  } finally {
    reader.releaseLock();
  }
  return bytes.subarray(0, size);
}

export async function readJsonObject(request: Request, maxBytes = 96 * 1024): Promise<Record<string, unknown>> {
  const bytes = await readBytes(request, maxBytes);
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new AppError('Invalid JSON request.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('A JSON object is required.');
  }
  return body as Record<string, unknown>;
}
