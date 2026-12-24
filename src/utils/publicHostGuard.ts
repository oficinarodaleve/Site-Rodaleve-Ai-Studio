export const OFFICIAL_GESTOR_URL = 'https://oficinarodaleve.ai.studio/gestor';

export const INTERNAL_ONLY_ROUTE_PREFIXES = [
  '/gestor',
  '/box',
  '/seguradoras',
  '/relatorio',
] as const;

export function isInternalOnlyRoute(pathname: string): boolean {
  const normalized = (pathname || '/').trim().toLowerCase().replace(/\/+$/, '') || '/';
  return INTERNAL_ONLY_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export function isExternalPublicHost(hostname?: string): boolean {
  const host = (
    hostname !== undefined
      ? hostname
      : typeof window !== 'undefined'
        ? window.location.hostname
        : ''
  )
    .trim()
    .toLowerCase();

  if (!host) return false;
  if (
    host === 'oficinarodaleve.ai.studio' ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app')
  ) {
    return false;
  }
  return true;
}

export function shouldRedirectPublicHostRoute(pathname: string, hostname?: string): boolean {
  return isExternalPublicHost(hostname) && isInternalOnlyRoute(pathname);
}
