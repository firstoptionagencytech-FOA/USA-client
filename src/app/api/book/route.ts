import { NextRequest, NextResponse } from 'next/server';
import { verifySlotStillAvailable, createGoogleCalendarEvent, invalidateAvailabilityCache } from '@/lib/calendar';
import { getLeadById, saveBooking, updateBooking, getSettings, updateLeadStatus } from '@/lib/storage';
import { sendBookingEmail } from '@/lib/email';
import { scheduleBookingReminders } from '@/lib/qstash';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { lead_id, start_time, end_time, prospect_timezone } = body;

    if (!lead_id || !start_time || !end_time) {
      return NextResponse.json(
        { success: false, error: 'Lead ID, start time, and end time are required.' },
        { status: 400 }
      );
    }

    const lead = await getLeadById(lead_id);
    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead not found.' }, { status: 404 });
    }

    const settings = await getSettings();
    const timezone = prospect_timezone || settings.business_timezone;

    // Concurrency Guard: Check if slot was just taken by another user
    const isAvailable = await verifySlotStillAvailable(start_time, end_time);
    if (!isAvailable) {
      return NextResponse.json(
        {
          success: false,
          error: 'This appointment slot was just reserved or is no longer available. Please select another time.',
        },
        { status: 409 }
      );
    }

    // Create the event in Google Calendar
    const calendarResult = await createGoogleCalendarEvent({
      lead,
      meetingStart: start_time,
      meetingEnd: end_time,
      timezone,
    });

    // Save booking to internal database
    const booking = await saveBooking({
      lead_id,
      meeting_title: `JIT Helpdesk Demo: ${lead.company_name || lead.full_name}`,
      meeting_start: start_time,
      meeting_end: end_time,
      admin_timezone: settings.business_timezone,
      prospect_timezone: timezone,
      google_calendar_event_id: calendarResult.eventId,
      meeting_link: calendarResult.meetingLink,
      status: 'confirmed',
    });

    // Update lead status to meeting_booked
    await updateLeadStatus(lead_id, 'meeting_booked');

    // Invalidate availability cache so booked slot is purged for all users immediately
    invalidateAvailabilityCache();

    // Send instant confirmation email via Gmail + schedule 24h, 5h, 1h, 5m QStash reminders
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || 'jewarinternational.vercel.app';
    const isLocalhost = host.includes('localhost') || host.includes('127.0.0.1');
    const protocol = req.headers.get('x-forwarded-proto') || (isLocalhost ? 'http' : 'https');
    const baseUrl = isLocalhost ? 'https://jewarinternational.vercel.app' : `${protocol}://${host}`;

    const [emailResult, qstashIds] = await Promise.all([
      sendBookingEmail({ booking, lead, stage: 'instant' }),
      scheduleBookingReminders(booking, baseUrl),
    ]);

    if (emailResult.sent || qstashIds.length > 0) {
      await updateBooking(booking.id, {
        ...(emailResult.sent ? { reminded_instant: true } : {}),
        ...(qstashIds.length > 0 ? { qstash_message_ids: qstashIds } : {}),
      });
    }

    return NextResponse.json({
      success: true,
      booking,
      emailAutomation: {
        instantEmailSent: emailResult.sent,
        scheduledRemindersCount: qstashIds.length,
      },
      message: 'Appointment successfully confirmed and scheduled!',
    });
  } catch (err: any) {
    console.error('Booking API Error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
