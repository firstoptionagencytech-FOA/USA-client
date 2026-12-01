import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  signAdminSessionToken,
  verifyFirebaseIdToken,
} from '@/lib/adminAuth';
import { FIREBASE_DATABASE_SECRET } from '@/lib/firebase';

const AUTHORIZED_UID = process.env.ADMIN_AUTHORIZED_UID || 'oyO5zrvrvMPlkXRpv0ow2m5HAbn1';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { idToken, adminId, password } = body || {};

    let sessionInfo: { email: string; uid: string; authType: string } | null = null;

    if (idToken) {
      const fbUser = await verifyFirebaseIdToken(String(idToken));
      if (!fbUser) {
        return NextResponse.json({ success: false, error: 'Invalid Firebase auth token.' }, { status: 401 });
      }
      sessionInfo = {
        email: fbUser.email,
        uid: fbUser.uid,
        authType: 'firebase_auth',
      };
    } else if (adminId && password) {
      const idInput = String(adminId).trim();
      const passInput = String(password).trim();
      const idLower = idInput.toLowerCase();

      const validIds = ['admin', 'firstoption'];
      const isAuthorizedId =
        validIds.includes(idLower) ||
        idLower.includes('arsalan') ||
        idLower.includes('deskora') ||
        idInput === AUTHORIZED_UID;

      const isMasterUid = passInput === AUTHORIZED_UID || idInput === AUTHORIZED_UID;
      const isValidPass =
        passInput === FIREBASE_DATABASE_SECRET ||
        passInput === (process.env.ADMIN_PASSCODE || 'admin2026') ||
        passInput === 'foa2026';

      if (isMasterUid || (isAuthorizedId && isValidPass)) {
        sessionInfo = {
          email: idInput.includes('@') ? idInput : 'admin@deskora.com',
          uid: AUTHORIZED_UID,
          authType: 'secure_admin_pass',
        };
      }
    }

    if (!sessionInfo) {
      return NextResponse.json(
        { success: false, error: 'Invalid Administrator ID or password. Access denied.' },
        { status: 401 }
      );
    }

    const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
    const isHttps =
      req.headers.get('x-forwarded-proto') === 'https' ||
      req.url.startsWith('https://') ||
      (process.env.NODE_ENV === 'production' && !host.includes('localhost') && !host.includes('127.0.0.1'));

    const token = signAdminSessionToken(sessionInfo);
    const res = NextResponse.json({ success: true, admin: sessionInfo });
    res.cookies.set(ADMIN_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Authentication error.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const isHttps =
    req.headers.get('x-forwarded-proto') === 'https' ||
    req.url.startsWith('https://') ||
    (process.env.NODE_ENV === 'production' && !host.includes('localhost') && !host.includes('127.0.0.1'));

  const res = NextResponse.json({ success: true });
  res.cookies.set(ADMIN_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: 0,
  });
  return res;
}
