import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isCodeSessionToken, verifyCodeSessionToken } from '../lib/session-token.ts';
import { isCodeSessionActiveInSql } from '../db/repository.ts';

export const PLATFORM_ADMIN_EMAIL = 'akasanka399@gmail.com';

export interface AuthUser {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser | DecodedIdToken;
  isCodeSession?: boolean;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Jeton d’authentification manquant.' });
    return;
  }

  if (isCodeSessionToken(token)) {
    const payload = verifyCodeSessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session par code invalide ou expirée.' });
      return;
    }
    try {
      const active = await isCodeSessionActiveInSql(payload.uid, payload.subId);
      if (!active) {
        res.status(403).json({
          error:
            'Accès suspendu ou expiré. Contactez le 70 47 83 22 / 76 12 78 09.',
        });
        return;
      }
      req.isCodeSession = true;
      req.user = {
        uid: payload.uid,
        email: '',
        email_verified: false,
        name: payload.name,
      };
      next();
    } catch (error) {
      console.error('Error verifying code session:', error);
      res.status(500).json({ error: 'Vérification de session impossible.' });
    }
    return;
  }

  try {
    req.isCodeSession = false;
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Session invalide ou expirée.' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void => {
  if (req.isCodeSession) {
    res.status(403).json({ error: 'Accès réservé à l’administrateur.' });
    return;
  }
  const email = (req.user?.email || '').toLowerCase();
  const verified = req.user?.email_verified === true;
  if (!verified || email !== PLATFORM_ADMIN_EMAIL) {
    res.status(403).json({ error: 'Accès réservé à l’administrateur.' });
    return;
  }
  next();
};
