import { NextRequest, NextResponse } from 'next/server';
import { getBookingById, getLeadById, updateBooking } from '@/lib/storage';
import { sendBookingEmail, ReminderStage } from '@/lib/email';
import { verifyQStashSignature } from '@/lib/qstash';
import { getAdminSessionFromRequest } from '@/lib/adminAuth';

const VALID_STAGES: ReminderStage[] = ['instant', '24h', '5h', '1h', '5m'];

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('upstash-signature') || req.headers.get('Upstash-Signature');
    const cronSecret = req.headers.get('x-cron-secret');
    const adminSession = getAdminSessionFromRequest(req);

    const isAuthorized =
      verifyQStashSignature(signature, rawBody) ||
      (process.env.CRON_SECRET && cronSecret === process.env.CRON_SECRET) ||
      Boolean(adminSession);

    if (!isAuthorized) {
      return NextResponse.json({ success: false, error: 'Unauthorized reminder trigger' }, { status: 401 });
    }

    const body = JSON.parse(rawBody || '{}');
    const { bookingId, stage } = body as { bookingId?: string; stage?: ReminderStage };

    if (!bookingId || !stage || !VALID_STAGES.includes(stage)) {
      return NextResponse.json({ success: false, error: 'Invalid bookingId or stage' }, { status: 400 });
    }

    const booking = await getBookingById(bookingId);
    if (!booking) {
      return NextResponse.json({ success: true, skipped: 'booking_not_found' });
    }
    if (booking.status !== 'confirmed') {
      return NextResponse.json({ success: true, skipped: `status_${booking.status}` });
    }

    const lead = await getLeadById(booking.lead_id);
    if (!lead || lead.is_deleted) {
      return NextResponse.json({ success: true, skipped: 'lead_deleted' });
    }

    // Deduplication check so no stage fires twice
    const flagKey = `reminded_${stage}` as keyof typeof booking;
    if (booking[flagKey]) {
      return NextResponse.json({ success: true, skipped: 'already_sent' });
    }

    // Do not send pre-meeting reminders if meeting has already started > 5 mins ago
    const meetingMs = new Date(booking.meeting_start).getTime();
    if (stage !== 'instant' && Number.isFinite(meetingMs) && meetingMs < Date.now() - 5 * 60 * 1000) {
      return NextResponse.json({ success: true, skipped: 'meeting_already_started' });
    }

    const result = await sendBookingEmail({ booking, lead, stage });

    if (result.sent) {
      await updateBooking(booking.id, { [flagKey]: true } as any);
    }

    return NextResponse.json({
      success: true,
      sent: result.sent,
      stage,
      bookingId: booking.id,
      ...(result.error ? { notice: result.error } : {}),
    });
  } catch (err: any) {
    console.error('Reminder trigger error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
