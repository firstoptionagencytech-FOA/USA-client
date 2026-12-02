import crypto from 'crypto';
import { Booking } from '@/types';
import { ReminderStage } from './email';

const QSTASH_BASE_URL = (process.env.QSTASH_URL || 'https://qstash.upstash.io').replace(/\/$/, '');

function getQStashToken(): string {
  return (process.env.QSTASH_TOKEN || process.env.UPSTASH_QSTASH_TOKEN || '').trim();
}

export function isQStashConfigured(): boolean {
  return Boolean(getQStashToken());
}

/**
 * Schedules exact 24h, 5h, 1h, and 5m reminder callbacks via Upstash QStash (`Upstash-Not-Before`).
 * Skips any reminder window that is already in the past.
 */
export async function scheduleBookingReminders(
  booking: Booking,
  baseUrl: string
): Promise<string[]> {
  const token = getQStashToken();
  if (!token) {
    console.info('[QStash] QSTASH_TOKEN not set; skipping remote reminder scheduling.');
    return [];
  }

  const meetingMs = new Date(booking.meeting_start).getTime();
  if (!Number.isFinite(meetingMs)) return [];

  const cleanBase = baseUrl.replace(/\/$/, '');
  const destinationUrl = `${cleanBase}/api/reminders/trigger`;

  const stages: { stage: Exclude<ReminderStage, 'instant'>; offsetMs: number }[] = [
    { stage: '24h', offsetMs: 24 * 60 * 60 * 1000 },
    { stage: '5h', offsetMs: 5 * 60 * 60 * 1000 },
    { stage: '1h', offsetMs: 1 * 60 * 60 * 1000 },
    { stage: '5m', offsetMs: 5 * 60 * 1000 },
  ];

  const nowSec = Math.floor(Date.now() / 1000);
  const messageIds: string[] = [];

  await Promise.all(
    stages.map(async ({ stage, offsetMs }) => {
      const targetSec = Math.floor((meetingMs - offsetMs) / 1000);
      // Only schedule reminders whose trigger time is at least 30 seconds in the future
      if (targetSec <= nowSec + 30) return;

      try {
        const res = await fetch(`${QSTASH_BASE_URL}/v2/publish/${encodeURIComponent(destinationUrl)}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Upstash-Not-Before': String(targetSec),
            'Upstash-Retries': '2',
          },
          body: JSON.stringify({
            bookingId: booking.id,
            stage,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          if (data?.messageId) {
            messageIds.push(data.messageId);
          }
        } else {
          const errText = await res.text();
          console.warn(`[QStash] Schedule (${stage}) failed:`, errText);
        }
      } catch (err) {
        console.warn(`[QStash] Schedule (${stage}) error:`, err);
      }
    })
  );

  return messageIds;
}

/**
 * Cancels previously scheduled QStash messages when a booking is cancelled or lead is deleted.
 */
export async function cancelScheduledReminders(messageIds?: string[]): Promise<void> {
  const token = getQStashToken();
  if (!token || !Array.isArray(messageIds) || messageIds.length === 0) return;

  await Promise.all(
    messageIds.map(async msgId => {
      try {
        await fetch(`${QSTASH_BASE_URL}/v2/messages/${encodeURIComponent(msgId)}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
      } catch {
        // ignore if already delivered or expired
      }
    })
  );
}

/**
 * Verifies Upstash-Signature HS256 JWT using QSTASH_CURRENT_SIGNING_KEY / QSTASH_NEXT_SIGNING_KEY.
 */
function verifyJwtWithKey(jwtToken: string, signingKey: string, rawBody: string): boolean {
  try {
    const parts = jwtToken.split('.');
    if (parts.length !== 3) return false;
    const [headerB64, payloadB64, sigB64] = parts;

    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    if (header.alg !== 'HS256') return false;

    const expectedSig = crypto
      .createHmac('sha256', signingKey)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');

    const a = Buffer.from(sigB64);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

    const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (claims.iss !== 'Upstash') return false;
    if (claims.exp && claims.exp < nowSec) return false;
    if (claims.nbf && claims.nbf > nowSec + 5) return false;

    if (claims.body) {
      const bodyHash = crypto.createHash('sha256').update(rawBody, 'utf8').digest('base64url');
      if (claims.body !== bodyHash) return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function verifyQStashSignature(signature: string | null, rawBody: string): boolean {
  if (!signature) return false;
  const currentKey = (process.env.QSTASH_CURRENT_SIGNING_KEY || '').trim();
  const nextKey = (process.env.QSTASH_NEXT_SIGNING_KEY || '').trim();

  if (currentKey && verifyJwtWithKey(signature, currentKey, rawBody)) return true;
  if (nextKey && verifyJwtWithKey(signature, nextKey, rawBody)) return true;
  return false;
}
