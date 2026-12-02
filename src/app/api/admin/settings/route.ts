import { NextRequest, NextResponse } from 'next/server';
import { getSettings, updateSettings } from '@/lib/storage';
import { getAdminSessionFromRequest } from '@/lib/adminAuth';
import { invalidateAvailabilityCache } from '@/lib/calendar';
import { isQStashConfigured } from '@/lib/qstash';

function sanitizeSettings(settings: any) {
  const {
    google_client_secret,
    google_access_token,
    google_refresh_token,
    ...safe
  } = settings || {};

  return {
    ...safe,
    google_client_secret: '',
    has_google_client_secret: Boolean(google_client_secret),
    has_qstash_configured: isQStashConfigured(),
  };
}

export async function GET(req: NextRequest) {
  const session = getAdminSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const settings = await getSettings();
    return NextResponse.json(
      { success: true, settings: sanitizeSettings(settings) },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = getAdminSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const {
      google_client_secret,
      google_access_token: _ignoredAccess,
      google_refresh_token: _ignoredRefresh,
      has_google_client_secret: _ignoredFlag,
      ...rest
    } = body || {};

    const updates: Record<string, any> = { ...rest };
    if (typeof google_client_secret === 'string' && google_client_secret.trim().length > 0 && !google_client_secret.includes('•')) {
      updates.google_client_secret = google_client_secret.trim();
    }

    const updated = await updateSettings(updates);
    invalidateAvailabilityCache();
    return NextResponse.json({ success: true, settings: sanitizeSettings(updated) });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
