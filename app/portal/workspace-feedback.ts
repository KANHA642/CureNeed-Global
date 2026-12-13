// An attachment stays in the browser download manager. Only plain-text errors
// from the same-origin download endpoint render a document in the target frame.
export function downloadMessage(doc: Document | null) {
  if (!doc || doc.URL === 'about:blank') return '';
  const message = doc.contentType === 'text/plain' && doc.body?.textContent?.trim();
  return message || 'The file could not be downloaded. Please try again shortly.';
}

export async function saveAndRefresh<T>(
  submit: () => Promise<T>,
  refresh: () => Promise<unknown>,
  warn: (message: string) => void,
) {
  const result = await submit();
  try {
    await refresh();
  } catch (error) {
    warn('Saved, but the workspace could not refresh. ' +
      (error instanceof Error ? error.message : 'Please refresh the page shortly.'));
  }
  return result;
}
