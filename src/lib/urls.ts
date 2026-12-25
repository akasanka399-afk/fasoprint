const STORAGE_KEY = 'fasoprint_public_origin';

export function isPrivateDevOrigin(): boolean {
  return window.location.origin.includes('://ais-dev-');
}

export function getStoredPublicOrigin(): string {
  try {
    return (localStorage.getItem(STORAGE_KEY) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function setStoredPublicOrigin(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/\/+$/, '');
  try {
    if (!cleaned) {
      localStorage.removeItem(STORAGE_KEY);
      return '';
    }
    const parsed = new URL(cleaned);
    const normalized = parsed.origin;
    localStorage.setItem(STORAGE_KEY, normalized);
    return normalized;
  } catch {
    return '';
  }
}

export function getPublicAppOrigin(): string {
  const stored = getStoredPublicOrigin();
  if (stored) {
    return stored;
  }
  return window.location.origin;
}

export function getShopShareUrl(shopCode: string): string {
  return `${getPublicAppOrigin()}/?s=${encodeURIComponent(shopCode.toUpperCase())}`;
}
