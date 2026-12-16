const YT_SID_STORAGE_KEY = 'dnl-yt-sid';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getYouTubeSessionId(): string {
  try {
    const existing = localStorage.getItem(YT_SID_STORAGE_KEY);
    if (existing && UUID_REGEX.test(existing)) {
      return existing;
    }
    const created = crypto.randomUUID();
    localStorage.setItem(YT_SID_STORAGE_KEY, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

export function getYouTubeSessionHeaders(): Record<string, string> {
  return {
    'X-DNL-Session': getYouTubeSessionId(),
  };
}
