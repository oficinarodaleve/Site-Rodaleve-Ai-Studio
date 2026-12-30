import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { findAuthorizedAdminByEmail, getOrCreateUser } from '../db/repository.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  decodeAdminOrConsultantToken,
  ensurePanelSessionVersionLoaded,
  extractAdminCookieFromRequest,
  extractBearerFromRequest,
  isSameOriginOrCustomHeader,
} from '../server/panelAuth.ts';
import { findConsultantByUsername } from '../server/seguradoras.ts';

import { splitFullName } from '../utils/seguradoras.ts';
import type { UnitId } from '../utils/units.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  adminAuthMethod?: 'firebase' | 'password' | 'consultant' | 'gestor';
  adminUser?: {
    id: number;
    email: string;
    name: string;
    role: string;
    unidade?: UnitId;
    unidades?: UnitId[];
    username?: string;
    first_name?: string;
    last_name?: string;
    whatsapp?: string;
    avatar_url?: string;
  };
}

function drainIncomingBody(req: AuthRequest) {
  if (req.readable && !req.readableEnded) {
    req.resume();
  }
}

const PASSWORD_ADMIN_USER = {
  id: 1,
  email: 'gestor@rodaleve.com.br',
  name: 'Gestor Rodaleve',
  role: 'admin',
};

async function attachClaimsIfValid(
  req: AuthRequest,
  token: string
): Promise<'ok' | 'invalid' | 'revoked_consultant'> {
  const claims = decodeAdminOrConsultantToken(token);
  if (!claims) return 'invalid';

  if (claims.role === 'consultant' || claims.role === 'gestor') {
    const row = claims.username ? await findConsultantByUsername(claims.username) : null;
    if (!row || row.active !== 1 || row.sessionVersion !== claims.consultantVer) {
      return 'revoked_consultant';
    }
    const resolvedRole = row.role === 'gestor' ? 'gestor' : 'consultant';
    const split = splitFullName(row.displayName);
    req.adminAuthMethod = resolvedRole;
    req.adminUser = {
      id: row.id,
      email: `${row.username}@rodaleve.local`,
      name: row.displayName,
      role: resolvedRole,
      username: row.username,
      first_name: row.firstName || split.firstName,
      last_name: row.lastName || split.lastName,
      whatsapp: row.whatsapp || '',
      avatar_url: row.avatarUrl || '',
    };
    return 'ok';
  }

  req.adminAuthMethod = 'password';
  req.adminUser = { ...PASSWORD_ADMIN_USER };
  return 'ok';
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  await ensurePanelSessionVersionLoaded();

  const bearerToken = extractBearerFromRequest(req);
  if (bearerToken) {
    const tokenCheck = await attachClaimsIfValid(req, bearerToken);
    if (tokenCheck === 'ok') {
      next();
      return;
    }
    if (tokenCheck === 'revoked_consultant') {
      drainIncomingBody(req);
      res.status(401).json({
        error: 'Sessão expirada ou desativada. Entre novamente.',
      });
      return;
    }
  }

  if (!bearerToken) {
    const cookieToken = extractAdminCookieFromRequest(req);
    if (cookieToken) {
      const cookieCheck = await attachClaimsIfValid(req, cookieToken);
      if (cookieCheck === 'ok') {
        const method = req.method.toUpperCase();
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !isSameOriginOrCustomHeader(req)) {
          drainIncomingBody(req);
          res.status(403).json({
            code: 'CSRF_CHECK_FAILED',
            error: 'Origem da requisição não autorizada.',
          });
          return;
        }
        next();
        return;
      }
    }

    drainIncomingBody(req);
    res.status(401).json({ error: 'Não autorizado. Faça login para continuar.' });
    return;
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(bearerToken);
    req.user = decodedToken;

    const email = (decodedToken.email || '').trim().toLowerCase();
    const displayName = typeof decodedToken.name === 'string' ? decodedToken.name : '';

    await getOrCreateUser(decodedToken.uid, email, displayName);

    const adminRecord = await findAuthorizedAdminByEmail(email);
    if (!adminRecord) {
      drainIncomingBody(req);
      res.status(403).json({
        error: 'Acesso restrito: este e-mail Google não possui permissão administrativa.',
      });
      return;
    }

    req.adminAuthMethod = 'firebase';
    req.adminUser = {
      id: adminRecord.id,
      email: adminRecord.email,
      name: displayName || adminRecord.name,
      role: adminRecord.role,
    };

    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    drainIncomingBody(req);
    res.status(401).json({ error: 'Sessão expirada ou inválida. Entre novamente com Google ou senha.' });
  }
};

export const requireAdminOnly = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.adminUser) {
    drainIncomingBody(req);
    res.status(401).json({ error: 'Não autorizado. Faça login para continuar.' });
    return;
  }
  if (
    req.adminUser.role === 'consultant' ||
    req.adminUser.role === 'gestor' ||
    req.adminUser.role === 'mecanico'
  ) {
    drainIncomingBody(req);
    res.status(403).json({
      code: 'ADMIN_ONLY',
      error:
        'Acesso restrito a administradores. Este perfil não tem permissão para alterar configurações estruturais do site.',
    });
    return;
  }
  next();
};

export const requireNotMecanicoWrite = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!req.adminUser) {
    try {
      await tryResolveAuthenticatedStaff(req);
    } catch {
      // Sem sessão staff válida (deixa o middleware seguinte decidir)
    }
  }
  if (req.adminUser?.role === 'mecanico') {
    drainIncomingBody(req);
    res.status(403).json({
      code: 'READ_ONLY_ROLE',
      error:
        'O perfil Mecânico/Técnico é somente leitura e não tem permissão para importar, sincronizar ou alterar dados.',
    });
    return;
  }
  next();
};

export async function tryResolveAuthenticatedStaff(
  req: AuthRequest
): Promise<{
  user: NonNullable<AuthRequest['adminUser']>;
  viaCookie: boolean;
} | null> {
  await ensurePanelSessionVersionLoaded();

  const bearerToken = extractBearerFromRequest(req);
  if (bearerToken) {
    const tokenCheck = await attachClaimsIfValid(req, bearerToken);
    if (tokenCheck === 'ok' && req.adminUser) {
      return { user: req.adminUser, viaCookie: false };
    }
    try {
      const decodedToken = await adminAuth.verifyIdToken(bearerToken);
      const email = (decodedToken.email || '').trim().toLowerCase();
      const displayName = typeof decodedToken.name === 'string' ? decodedToken.name : '';
      const adminRecord = await findAuthorizedAdminByEmail(email);
      if (adminRecord) {
        req.user = decodedToken;
        req.adminAuthMethod = 'firebase';
        req.adminUser = {
          id: adminRecord.id,
          email: adminRecord.email,
          name: displayName || adminRecord.name,
          role: adminRecord.role,
        };
        return { user: req.adminUser, viaCookie: false };
      }
    } catch {
      // Ignore invalid Firebase token here
    }
  }

  const cookieToken = extractAdminCookieFromRequest(req);
  if (cookieToken) {
    const cookieCheck = await attachClaimsIfValid(req, cookieToken);
    if (cookieCheck === 'ok' && req.adminUser) {
      return { user: req.adminUser, viaCookie: true };
    }
  }

  return null;
}

export const requirePanelOrStaffAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const {
    isPanelLockEnabled,
    verifyPanelToken,
    extractPanelCookieFromRequest,
  } = await import('../server/panelAuth.ts');

  await ensurePanelSessionVersionLoaded();
  const lockEnabled = await isPanelLockEnabled();
  if (!lockEnabled) {
    next();
    return;
  }

  const bearerToken = extractBearerFromRequest(req);
  if (bearerToken && verifyPanelToken(bearerToken)) {
    next();
    return;
  }

  const panelCookie = extractPanelCookieFromRequest(req);
  if (panelCookie && verifyPanelToken(panelCookie)) {
    const method = req.method.toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !isSameOriginOrCustomHeader(req)) {
      drainIncomingBody(req);
      res.setHeader('Cache-Control', 'no-store');
      res.status(403).json({
        code: 'CSRF_CHECK_FAILED',
        error: 'Origem da requisição não autorizada.',
      });
      return;
    }
    next();
    return;
  }

  const staff = await tryResolveAuthenticatedStaff(req);
  if (staff) {
    const method = req.method.toUpperCase();
    if (
      staff.viaCookie &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
      !isSameOriginOrCustomHeader(req)
    ) {
      drainIncomingBody(req);
      res.setHeader('Cache-Control', 'no-store');
      res.status(403).json({
        code: 'CSRF_CHECK_FAILED',
        error: 'Origem da requisição não autorizada.',
      });
      return;
    }
    next();
    return;
  }

  drainIncomingBody(req);
  res.setHeader('Cache-Control', 'no-store');
  res.status(401).json({
    code: 'PANEL_AUTH_REQUIRED',
    error: 'Acesso bloqueado. Faça login ou digite a senha do painel para continuar.',
  });
};
