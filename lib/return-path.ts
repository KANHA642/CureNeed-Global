export function safeReturnPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return '/portal';
  try {
    const url = new URL(value, 'https://app.local');
    if (url.origin !== 'https://app.local' || !['/portal','/start'].includes(url.pathname)) return '/portal';
    return url.pathname + url.search;
  } catch { return '/portal'; }
}
