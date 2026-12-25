import { DEMO_SHOP } from '../types';

export interface AppRoute {
  mode: 'app' | 'sender' | 'admin';
  shopCode: string;
}

export function getInitialRoute(): AppRoute {
  if (typeof window === 'undefined') {
    return { mode: 'app', shopCode: DEMO_SHOP.shopCode };
  }
  const pathname = window.location.pathname;
  if (/^\/admin\/?$/.test(pathname)) {
    return { mode: 'admin', shopCode: DEMO_SHOP.shopCode };
  }
  const pathMatch = pathname.match(/^\/s\/([A-Za-z0-9-]+)\/?$/);
  if (pathMatch) {
    return { mode: 'sender', shopCode: pathMatch[1].toUpperCase() };
  }
  const params = new URLSearchParams(window.location.search);
  const queryCode = (params.get('s') || '').trim().toUpperCase();
  if (/^[A-Z0-9-]{4,24}$/.test(queryCode)) {
    return { mode: 'sender', shopCode: queryCode };
  }
  const hashMatch = window.location.hash.match(/^#\/s\/([A-Za-z0-9-]+)\/?$/);
  if (hashMatch) {
    return { mode: 'sender', shopCode: hashMatch[1].toUpperCase() };
  }
  return { mode: 'app', shopCode: DEMO_SHOP.shopCode };
}
