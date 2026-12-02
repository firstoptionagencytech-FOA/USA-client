import { NextRequest, NextResponse } from 'next/server';
import { getAdminSessionFromRequest } from '@/lib/adminAuth';
import { getSettings } from '@/lib/storage';
import { sendBookingEmail } from '@/lib/email';
import { Booking, Lead } from '@/types';

export async function POST(req: NextRequest) {
  const session = getAdminSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const settings = await getSettings(true);
    const targetEmail =
      (typeof body?.toEmail === 'string' && body.toEmail.includes('@') ? body.toEmail.trim() : '') ||
      (settings.google_calendar_id && settings.google_calendar_id.includes('@') ? settings.google_calendar_id : '');

    if (!targetEmail) {
      return NextResponse.json(
        { success: false, error: 'No connected Gmail address found. Connect Google Calendar first.' },
        { status: 400 }
      );
    }

    const demoStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const demoEnd = new Date(demoStart.getTime() + 30 * 60 * 1000);

    const sampleLead: Lead = {
      id: 'test_lead',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      full_name: 'Tushar (Test)',
      email: targetEmail,
      phone: '+1 (555) 234-5678',
      company_name: 'JIT Helpdesk',
      survey_answers: {},
      is_qualified: true,
      status: 'meeting_booked',
      utm_params: {},
    };

    const sampleBooking: Booking = {
      id: 'test_booking',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      lead_id: 'test_lead',
      meeting_title: 'JIT Helpdesk Demo (Test)',
      meeting_start: demoStart.toISOString(),
      meeting_end: demoEnd.toISOString(),
      admin_timezone: settings.business_timezone || 'Asia/Kolkata',
      prospect_timezone: 'America/New_York',
      meeting_link: settings.google_meet_link || 'https://meet.google.com/new',
      status: 'confirmed',
      reschedule_token: 'test',
    };

    const result = await sendBookingEmail({
      booking: sampleBooking,
      lead: sampleLead,
      stage: 'instant',
    });

    if (!result.sent) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || 'Could not send email. Please enable Gmail API & click Allow Gmail Send.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      sentTo: targetEmail,
      message: `Test email successfully sent to ${targetEmail}!`,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Test email failed' }, { status: 500 });
  }
}
