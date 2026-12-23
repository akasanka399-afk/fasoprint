import crypto from 'crypto';

const TOKEN_PREFIX = 'fpc.';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

// In-memory random fallback ensures zero hardcoded secrets when SESSION_SECRET is unset
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

export interface CodeSessionPayload {
  uid: string;
  shopId: string;
  subId: string;
  code: string;
  name: string;
  exp: number;
}

function sign(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
}

export function createCodeSessionToken(input: Omit<CodeSessionPayload, 'exp'>): string {
  const payload: CodeSessionPayload = {
    uid: input.uid,
    shopId: input.shopId,
    subId: input.subId,
    code: input.code,
    name: input.name.slice(0, 80),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = sign(encoded);
  return `${TOKEN_PREFIX}${encoded}.${signature}`;
}

export function isCodeSessionToken(token: string): boolean {
  return token.startsWith(TOKEN_PREFIX);
}

export function verifyCodeSessionToken(token: string): CodeSessionPayload | null {
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const body = token.slice(TOKEN_PREFIX.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = body.slice(0, dotIdx);
  const receivedSig = body.slice(dotIdx + 1);
  if (!encoded || !receivedSig) return null;

  const expectedSig = sign(encoded);
  const a = Buffer.from(receivedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<CodeSessionPayload>;
    if (
      typeof parsed.uid !== 'string' ||
      !parsed.uid.startsWith('code_') ||
      typeof parsed.shopId !== 'string' ||
      typeof parsed.subId !== 'string' ||
      typeof parsed.code !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      uid: parsed.uid,
      shopId: parsed.shopId,
      subId: parsed.subId,
      code: parsed.code,
      name: typeof parsed.name === 'string' ? parsed.name : 'Secrétariat',
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
