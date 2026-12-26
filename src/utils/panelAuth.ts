// Token assinado pelo servidor mantido estritamente em memória JS (nunca em localStorage/sessionStorage).
// Persistência entre recarregamentos é garantida pelo cookie HttpOnly emitido pelo servidor;
// localStorage guarda apenas um marcador booleano não-sensível de UI.
let inMemoryPanelToken = '';

const PANEL_UNLOCKED_HINT_KEY = 'rodaleve_panel_unlocked_hint';

export function hasPanelUnlockedHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage?.getItem(PANEL_UNLOCKED_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPanelUnlockedHint(unlocked: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (unlocked) {
      window.localStorage?.setItem(PANEL_UNLOCKED_HINT_KEY, '1');
    } else {
      window.localStorage?.removeItem(PANEL_UNLOCKED_HINT_KEY);
    }
  } catch {
    // Ignora bloqueio de storage
  }
}

export function getPanelToken(): string {
  return inMemoryPanelToken;
}

export function setPanelToken(token: string): void {
  inMemoryPanelToken = token.trim();
}

export function clearPanelToken(): void {
  inMemoryPanelToken = '';
  setPanelUnlockedHint(false);
}

import type { AdminUser, PublicPanelSeoConfig } from '../types';
import {
  claimStaticAdminPassword,
  clearStaticSession,
  getStaticSessionUser,
  hasStaticAdminPasswordConfigured,
  isJsonResponse,
  isStaticPanelUnlocked,
  markStaticHostMode,
  setStaticPanelUnlocked,
  verifyStaticAdminPassword,
} from './staticFallback';

export interface PanelStatusResponse {
  configured: boolean;
  unlocked: boolean;
  lockEnabled?: boolean;
  panelModules?: PublicPanelSeoConfig;
  token?: string;
  user?: AdminUser;
}

function buildStaticPanelStatus(): PanelStatusResponse {
  const staticUser = getStaticSessionUser();
  const unlocked = isStaticPanelUnlocked() || Boolean(staticUser);
  if (unlocked) {
    setPanelUnlockedHint(true);
  }
  return {
    configured: hasStaticAdminPasswordConfigured(),
    unlocked,
    lockEnabled: true,
    ...(staticUser ? { user: staticUser } : {}),
  };
}

export async function fetchPanelStatus(): Promise<PanelStatusResponse> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (inMemoryPanelToken) {
    headers.Authorization = `Bearer ${inMemoryPanelToken}`;
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const res = await fetch('/api/panel/status', {
      headers,
      credentials: 'include',
      signal: controller?.signal,
    });
    if (!isJsonResponse(res)) {
      markStaticHostMode();
      return buildStaticPanelStatus();
    }
    if (!res.ok) {
      throw new Error('Não foi possível verificar o bloqueio de acesso do painel.');
    }
    const data = (await res.json()) as PanelStatusResponse;
    if (data.unlocked) {
      if (data.token) {
        setPanelToken(data.token);
      }
      setPanelUnlockedHint(true);
    } else if (!getStaticSessionUser()) {
      clearPanelToken();
    }
    return data;
  } catch (err) {
    if (err instanceof Error && /verificar o bloqueio/.test(err.message)) {
      throw err;
    }
    return buildStaticPanelStatus();
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export async function unlockPanelWithPassword(password: string): Promise<{
  ok: boolean;
  token?: string;
  needsSetup?: boolean;
  error?: string;
}> {
  try {
    const res = await fetch('/api/panel/unlock', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'include',
      body: JSON.stringify({ password }),
    });
    if (!isJsonResponse(res)) {
      markStaticHostMode();
      const localRes = await verifyStaticAdminPassword(password);
      if (localRes.ok) {
        setStaticPanelUnlocked(true);
        setPanelUnlockedHint(true);
        return { ok: true };
      }
      return {
        ok: false,
        needsSetup: localRes.needsSetup,
        error: localRes.error || 'Senha incorreta. Tente novamente.',
      };
    }
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      code?: string;
      error?: string;
    };
    if (!res.ok || !data.token) {
      return {
        ok: false,
        needsSetup: data.code === 'PANEL_PASSWORD_UNSET',
        error: data.error || 'Senha incorreta. Tente novamente.',
      };
    }
    setPanelToken(data.token);
    setPanelUnlockedHint(true);
    return { ok: true, token: data.token };
  } catch {
    const localRes = await verifyStaticAdminPassword(password);
    if (localRes.ok) {
      setStaticPanelUnlocked(true);
      setPanelUnlockedHint(true);
      return { ok: true };
    }
    return {
      ok: false,
      needsSetup: localRes.needsSetup,
      error: localRes.error || 'Senha incorreta. Tente novamente.',
    };
  }
}

export async function claimInitialPanelPassword(password: string): Promise<{
  ok: boolean;
  token?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/panel/claim', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'include',
      body: JSON.stringify({ password }),
    });
    if (!isJsonResponse(res)) {
      markStaticHostMode();
      const localRes = await claimStaticAdminPassword(password);
      if (localRes.ok) {
        setStaticPanelUnlocked(true);
        setPanelUnlockedHint(true);
        return { ok: true };
      }
      return {
        ok: false,
        error: localRes.error || 'Não foi possível definir a senha inicial.',
      };
    }
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      error?: string;
    };
    if (!res.ok || !data.token) {
      return {
        ok: false,
        error: data.error || 'Não foi possível definir a senha inicial.',
      };
    }
    setPanelToken(data.token);
    setPanelUnlockedHint(true);
    return { ok: true, token: data.token };
  } catch {
    const localRes = await claimStaticAdminPassword(password);
    if (localRes.ok) {
      setStaticPanelUnlocked(true);
      setPanelUnlockedHint(true);
      return { ok: true };
    }
    return {
      ok: false,
      error: localRes.error || 'Não foi possível definir a senha inicial.',
    };
  }
}

export async function logoutPanelSession(): Promise<void> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (inMemoryPanelToken) {
    headers.Authorization = `Bearer ${inMemoryPanelToken}`;
  }
  try {
    await fetch('/api/panel/logout', {
      method: 'POST',
      headers,
      credentials: 'include',
    });
  } catch {
    // Limpa estado local mesmo em falha de rede durante saída explícita
  } finally {
    clearPanelToken();
    clearStaticSession();
  }
}
