import { NextRequest, NextResponse } from 'next/server';
import { getBookingById, updateBookingStatus } from '@/lib/storage';
import { getAdminSessionFromRequest } from '@/lib/adminAuth';
import { deleteGoogleCalendarEvent, invalidateAvailabilityCache } from '@/lib/calendar';
import { cancelScheduledReminders } from '@/lib/qstash';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = getAdminSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await req.json();
    const { status, cancellation_reason } = body;

    const existing = await getBookingById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Booking not found.' }, { status: 404 });
    }

    const updated = await updateBookingStatus(id, status, cancellation_reason);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Booking not found.' }, { status: 404 });
    }

    let googleCalendarRemoved = false;
    if (status === 'cancelled') {
      if (existing.google_calendar_event_id) {
        googleCalendarRemoved = await deleteGoogleCalendarEvent(existing.google_calendar_event_id);
      }
      if (existing.qstash_message_ids?.length) {
        await cancelScheduledReminders(existing.qstash_message_ids);
      }
    }

    invalidateAvailabilityCache();
    return NextResponse.json({ success: true, booking: updated, googleCalendarRemoved });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
