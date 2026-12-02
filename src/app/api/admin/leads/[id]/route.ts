import { NextRequest, NextResponse } from 'next/server';
import { getBookings, updateBookingStatus, updateLead } from '@/lib/storage';
import { getAdminSessionFromRequest } from '@/lib/adminAuth';
import { deleteGoogleCalendarEvent, invalidateAvailabilityCache } from '@/lib/calendar';
import { cancelScheduledReminders } from '@/lib/qstash';

async function cancelLeadBookings(leadId: string) {
  const allBookings = await getBookings();
  const leadBookings = allBookings.filter(b => b.lead_id === leadId && b.status === 'confirmed');
  for (const b of leadBookings) {
    await updateBookingStatus(b.id, 'cancelled', 'Lead moved to deleted section');
    if (b.google_calendar_event_id) {
      await deleteGoogleCalendarEvent(b.google_calendar_event_id);
    }
    if (b.qstash_message_ids?.length) {
      await cancelScheduledReminders(b.qstash_message_ids);
    }
  }
  if (leadBookings.length > 0) {
    invalidateAvailabilityCache();
  }
}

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
    const { status, internal_notes, is_deleted, deleted_at } = body;

    const updates: any = {};
    if (status !== undefined) updates.status = status;
    if (internal_notes !== undefined) updates.internal_notes = internal_notes;
    if (is_deleted !== undefined) updates.is_deleted = is_deleted;
    if (deleted_at !== undefined) updates.deleted_at = deleted_at;

    const updated = await updateLead(id, updates);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Lead not found.' }, { status: 404 });
    }

    if (is_deleted === true) {
      await cancelLeadBookings(id);
    }

    return NextResponse.json({ success: true, lead: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = getAdminSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await params;
    // Soft delete: keep record intact in deleted section
    const updated = await updateLead(id, {
      is_deleted: true,
      deleted_at: new Date().toISOString(),
    });
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Lead not found.' }, { status: 404 });
    }

    await cancelLeadBookings(id);
    return NextResponse.json({ success: true, lead: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
