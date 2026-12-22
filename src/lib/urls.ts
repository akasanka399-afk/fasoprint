export function isPrivateDevOrigin(): boolean {
  return window.location.origin.includes('://ais-dev-');
}

export function getPublicAppOrigin(): string {
  const origin = window.location.origin;
  // Bascule automatiquement le lien QR vers l'URL publique partagée (ais-pre-*)
  // afin que les téléphones clients ne tombent pas sur l'écran d'accès privé ais-dev-*
  if (origin.includes('://ais-dev-')) {
    return origin.replace('://ais-dev-', '://ais-pre-');
  }
  return origin;
}

export function getShopShareUrl(shopCode: string): string {
  return `${getPublicAppOrigin()}/s/${shopCode}`;
}
