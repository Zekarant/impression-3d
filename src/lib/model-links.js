// Les données historiques et les écritures peuvent venir d’un autre client.
export function safeModelLink(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text.length > 2000 || !/^https?:\/\/[^/\s?#\\][^\s\\]*$/i.test(text)) return null;
  try {
    const url = new URL(text);
    return url.username || url.password || url.href.length > 2000 ? null : url.href;
  } catch {
    return null;
  }
}
