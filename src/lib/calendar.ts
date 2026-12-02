import { google } from 'googleapis';
import { getSettings, getBookings, getLeads } from './storage';
import { TimeSlot, Lead } from '@/types';

// Shared authenticated Google OAuth2 client helper
export function createGoogleOAuthClient(settings?: any) {
  const clientId = (process.env.GOOGLE_CLIENT_ID || settings?.google_client_id || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || settings?.google_client_secret || '').trim();
  const refreshToken = (process.env.GOOGLE_REFRESH_TOKEN || settings?.google_refresh_token || '').trim();
  const envRedirect = process.env.GOOGLE_REDIRECT_URI?.trim();
  const redirectUri =
    envRedirect && !envRedirect.includes('localhost') && !envRedirect.includes('127.0.0.1')
      ? envRedirect
      : 'https://jewarinternational.vercel.app/api/auth/google/callback';

  if (!clientId || !clientSecret || !refreshToken) {
    return null;
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  return oauth2Client;
}

// Helper to obtain an authenticated Google Calendar API client
export function getGoogleCalendarClient(settings?: any) {
  const oauth2Client = createGoogleOAuthClient(settings);
  if (!oauth2Client) return null;
  return google.calendar({ version: 'v3', auth: oauth2Client });
}

export interface AvailabilityParams {
  date: string; // YYYY-MM-DD in prospectTimezone
  prospectTimezone: string;
}

// Short-lived in-memory availability cache (shortened to keep booked slots accurate)
interface AvailabilityCacheItem {
  timestamp: number;
  slots: TimeSlot[];
}

const availabilityCache = new Map<string, AvailabilityCacheItem>();
const CACHE_TTL_MS = 10 * 1000; // 10 seconds TTL
const inFlightRequests = new Map<string, Promise<TimeSlot[]>>();

/**
 * Invalidates the availability cache immediately.
 * Called automatically when an appointment is booked, cancelled, or settings change.
 */
export function invalidateAvailabilityCache() {
  availabilityCache.clear();
  inFlightRequests.clear();
}

/**
 * Shifts a YYYY-MM-DD string by deltaDays using UTC calendar arithmetic.
 */
function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return dt.toISOString().split('T')[0];
}

/**
 * Formats a Date object as YYYY-MM-DD in the specified IANA timezone.
 */
function getDateStrInTz(dateObj: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dateObj);
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/**
 * Returns day of week (0 = Sun .. 6 = Sat) for a YYYY-MM-DD date in the target IANA timezone.
 */
function getDayOfWeekInTz(dateStr: string, timeZone: string): number {
  const noonUtc = createDateInTz(dateStr, '12:00', timeZone);
  const shortDay = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
  }).format(noonUtc);
  return WEEKDAY_MAP[shortDay] ?? noonUtc.getUTCDay();
}

/**
 * Generates and verifies available & already-booked meeting slots for a given date,
 * strictly aligned to the prospect's calendar date in prospectTimezone,
 * consulting working hours, min notice, buffers, active DB bookings,
 * and the Google Calendar FreeBusy API.
 */
export async function getAvailableSlots(params: AvailabilityParams, forceRefresh = false): Promise<TimeSlot[]> {
  const { date, prospectTimezone } = params;
  const cacheKey = `${date}__${prospectTimezone}`;
  const nowTime = Date.now();

  if (!forceRefresh) {
    const cached = availabilityCache.get(cacheKey);
    if (cached && nowTime - cached.timestamp < CACHE_TTL_MS) {
      return cached.slots;
    }
  }

  let requestPromise = inFlightRequests.get(cacheKey);
  if (!requestPromise) {
    requestPromise = computeAvailableSlots(params).finally(() => {
      inFlightRequests.delete(cacheKey);
    });
    inFlightRequests.set(cacheKey, requestPromise);
  }

  const computedSlots = await requestPromise;
  availabilityCache.set(cacheKey, {
    timestamp: Date.now(),
    slots: computedSlots,
  });

  return computedSlots;
}

/**
 * Creates a UTC Date object matching a specific date and time string in a target IANA timezone.
 */
export function createDateInTz(dateStr: string, timeStr: string, timeZone: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, min] = timeStr.split(':').map(Number);
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, min, 0));

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(utcGuess);
  const m: Record<string, string> = {};
  for (const p of parts) m[p.type] = p.value;

  const inTzDate = new Date(
    Date.UTC(
      Number(m.year),
      Number(m.month) - 1,
      Number(m.day),
      Number(m.hour === '24' ? '0' : m.hour),
      Number(m.minute),
      Number(m.second)
    )
  );

  const diff = utcGuess.getTime() - inTzDate.getTime();
  return new Date(utcGuess.getTime() + diff);
}

async function computeAvailableSlots(params: AvailabilityParams): Promise<TimeSlot[]> {
  const { date, prospectTimezone } = params;
  const [settings, existingBookings, leads] = await Promise.all([
    getSettings(),
    getBookings(),
    getLeads(),
  ]);

  const businessTz = settings.business_timezone || 'America/New_York';
  const targetProspectTz = prospectTimezone || businessTz;
  const slotDurationMin = settings.meeting_duration_minutes || 30;
  const bufferBeforeMin = settings.buffer_before_minutes || 15;
  const bufferAfterMin = settings.buffer_after_minutes || 15;
  const minNoticeHours = settings.min_notice_hours || 2;
  const workingDays = Array.isArray(settings.working_days) && settings.working_days.length > 0
    ? settings.working_days
    : [1, 2, 3, 4, 5];

  // Check adjacent business dates so timezone offsets (e.g. IST <-> US ET/PT) never cause 1-day shift bugs
  const candidateBizDates = [shiftDateStr(date, -1), date, shiftDateStr(date, 1)];
  const windows: { start: Date; end: Date }[] = [];

  for (const bizDate of candidateBizDates) {
    const dayOfWeek = getDayOfWeekInTz(bizDate, businessTz);
    if (!workingDays.includes(dayOfWeek)) continue;

    const dayStartTime = createDateInTz(bizDate, settings.working_hours_start || '09:00', businessTz);
    let dayEndTime = createDateInTz(bizDate, settings.working_hours_end || '18:00', businessTz);

    // Support overnight shifts (e.g. 17:00 to 02:00 IST covering US daytime)
    if (dayEndTime.getTime() <= dayStartTime.getTime()) {
      dayEndTime = new Date(dayEndTime.getTime() + 24 * 60 * 60 * 1000);
    }

    windows.push({ start: dayStartTime, end: dayEndTime });
  }

  if (windows.length === 0) {
    return [];
  }

  const queryMin = new Date(Math.min(...windows.map(w => w.start.getTime())) - bufferBeforeMin * 60 * 1000);
  const queryMax = new Date(Math.max(...windows.map(w => w.end.getTime())) + bufferAfterMin * 60 * 1000);

  const now = new Date();
  const minBookingTime = new Date(now.getTime() + minNoticeHours * 60 * 60 * 1000);

  // 1. Fetch busy intervals from Google Calendar FreeBusy API if connected
  const busyIntervals: { start: Date; end: Date }[] = [];
  const calendarClient = getGoogleCalendarClient(settings);

  if (calendarClient) {
    try {
      const calendarId = settings.google_calendar_id || 'primary';
      const freeBusyResponse = await calendarClient.freebusy.query({
        requestBody: {
          timeMin: queryMin.toISOString(),
          timeMax: queryMax.toISOString(),
          timeZone: businessTz,
          items: [{ id: calendarId }],
        },
      });

      const calendars = freeBusyResponse.data.calendars;
      if (calendars && calendars[calendarId]?.busy) {
        for (const interval of calendars[calendarId].busy || []) {
          if (interval.start && interval.end) {
            busyIntervals.push({
              start: new Date(interval.start),
              end: new Date(interval.end),
            });
          }
        }
      }
    } catch (apiError) {
      console.error('Google Calendar FreeBusy API error:', apiError);
    }
  }

  // 2. Consult active internal database bookings (exclude cancelled bookings & soft-deleted leads)
  const deletedLeadIds = new Set(leads.filter(l => l.is_deleted).map(l => l.id));
  const activeBookings = existingBookings.filter(
    b => b.status === 'confirmed' && !deletedLeadIds.has(b.lead_id)
  );

  for (const b of activeBookings) {
    busyIntervals.push({
      start: new Date(b.meeting_start),
      end: new Date(b.meeting_end),
    });
  }

  // 3. Generate candidate slots that fall strictly on `date` in `targetProspectTz`
  const slots: TimeSlot[] = [];
  const seenStarts = new Set<string>();

  for (const win of windows) {
    let currentSlotStart = new Date(win.start);

    while (currentSlotStart.getTime() + slotDurationMin * 60 * 1000 <= win.end.getTime()) {
      const currentSlotEnd = new Date(currentSlotStart.getTime() + slotDurationMin * 60 * 1000);
      const isoStart = currentSlotStart.toISOString();

      if (!seenStarts.has(isoStart)) {
        // Strictly match the calendar date in the prospect's selected timezone
        const prospectDateStr = getDateStrInTz(currentSlotStart, targetProspectTz);

        if (prospectDateStr === date) {
          seenStarts.add(isoStart);

          // Hide expired / within-notice-window past slots
          const isPastNotice = currentSlotStart.getTime() > minBookingTime.getTime();
          if (isPastNotice) {
            const bufferedStart = new Date(currentSlotStart.getTime() - bufferBeforeMin * 60 * 1000);
            const bufferedEnd = new Date(currentSlotEnd.getTime() + bufferAfterMin * 60 * 1000);

            let isBusy = false;
            for (const busy of busyIntervals) {
              if (bufferedStart < busy.end && bufferedEnd > busy.start) {
                isBusy = true;
                break;
              }
            }

            let formattedTime = '';
            try {
              formattedTime = new Intl.DateTimeFormat('en-US', {
                hour: 'numeric',
                minute: '2-digit',
                hour12: true,
                timeZone: targetProspectTz,
              }).format(currentSlotStart);
            } catch {
              formattedTime = currentSlotStart.toLocaleTimeString('en-US', {
                hour: 'numeric',
                minute: '2-digit',
                hour12: true,
              });
            }

            // Include BOTH available and already-booked slots so UI displays "Booked" clearly beforehand
            slots.push({
              start: isoStart,
              end: currentSlotEnd.toISOString(),
              formattedTime,
              available: !isBusy,
            });
          }
        }
      }

      currentSlotStart = new Date(currentSlotStart.getTime() + slotDurationMin * 60 * 1000);
    }
  }

  slots.sort((a, b) => a.start.localeCompare(b.start));
  return slots;
}

/**
 * Re-validates slot availability directly before confirming a booking
 * to eliminate race conditions and double bookings.
 */
export async function verifySlotStillAvailable(startTimeIso: string, endTimeIso: string): Promise<boolean> {
  const [settings, bookings, leads] = await Promise.all([
    getSettings(),
    getBookings(),
    getLeads(),
  ]);

  const start = new Date(startTimeIso);
  const end = new Date(endTimeIso);
  const bufferBeforeMin = settings.buffer_before_minutes || 15;
  const bufferAfterMin = settings.buffer_after_minutes || 15;
  const bufferedStart = new Date(start.getTime() - bufferBeforeMin * 60 * 1000);
  const bufferedEnd = new Date(end.getTime() + bufferAfterMin * 60 * 1000);

  const deletedLeadIds = new Set(leads.filter(l => l.is_deleted).map(l => l.id));

  // Check internal confirmed bookings (with buffers)
  const conflict = bookings.some(
    b =>
      b.status === 'confirmed' &&
      !deletedLeadIds.has(b.lead_id) &&
      new Date(b.meeting_start) < bufferedEnd &&
      new Date(b.meeting_end) > bufferedStart
  );
  if (conflict) return false;

  // Check Google Calendar API if connected (pass settings so DB OAuth credentials are used)
  const calendarClient = getGoogleCalendarClient(settings);
  if (calendarClient) {
    try {
      const calendarId = settings.google_calendar_id || 'primary';
      const freeBusyResponse = await calendarClient.freebusy.query({
        requestBody: {
          timeMin: bufferedStart.toISOString(),
          timeMax: bufferedEnd.toISOString(),
          timeZone: settings.business_timezone,
          items: [{ id: calendarId }],
        },
      });
      const busyList = freeBusyResponse.data.calendars?.[calendarId]?.busy || [];
      if (busyList.length > 0) return false;
    } catch (e) {
      console.warn('Google FreeBusy re-check warning:', e);
    }
  }

  return true;
}

/**
 * Creates the Google Calendar Event with Google Meet conference link,
 * attendees, survey context, and lead identifiers.
 */
export async function createGoogleCalendarEvent(params: {
  lead: Lead;
  meetingStart: string;
  meetingEnd: string;
  timezone: string;
}) {
  const { lead, meetingStart, meetingEnd, timezone } = params;
  const settings = await getSettings();
  const calendarClient = getGoogleCalendarClient(settings);

  const title = `JIT Helpdesk Personalized Demo: ${lead.company_name || lead.full_name}`;
  const description = `
Personalized Product Demo & Architecture Walkthrough for JIT Helpdesk.

--- PROSPECT DETAILS ---
Lead Reference ID: ${lead.id}
Name: ${lead.full_name}
Business Name: ${lead.company_name || 'N/A'}
Email: ${lead.email}
Phone: ${lead.phone}

--- QUALIFICATION & SURVEY RESPONSES ---
Business Type: ${lead.survey_answers?.business_type || 'N/A'}
Role: ${lead.survey_answers?.role || 'N/A'}
Serving Paying Clients: ${lead.survey_answers?.serving_paying_clients || 'N/A'}
Budget Fit: ${lead.survey_answers?.budget_fit || 'N/A'}
Implementation Timeline: ${lead.survey_answers?.timeline || 'N/A'}

--- DEMO FOCUS ---
• Branded Customer Mobile App & Web Portal
• Owner Admin Dashboard & Service Management
• Quotes, Approvals & Integrated Payments
• Live Q&A and Deployment Roadmap
  `.trim();

  const customMeetLink = settings.google_meet_link?.trim();

  if (!calendarClient) {
    return {
      eventId: `mock_gcal_${Date.now()}`,
      meetingLink:
        customMeetLink ||
        `https://meet.google.com/jit-${Math.random().toString(36).substring(2, 6)}-${Math.random().toString(36).substring(2, 5)}`,
    };
  }

  try {
    const event = await calendarClient.events.insert({
      calendarId: settings.google_calendar_id || 'primary',
      conferenceDataVersion: customMeetLink ? 0 : 1,
      sendUpdates: 'all',
      requestBody: {
        summary: title,
        description: customMeetLink ? `${description}\n\nJoin Google Meet: ${customMeetLink}` : description,
        location: customMeetLink || undefined,
        start: {
          dateTime: meetingStart,
          timeZone: timezone,
        },
        end: {
          dateTime: meetingEnd,
          timeZone: timezone,
        },
        attendees: [{ email: lead.email, displayName: lead.full_name }],
        ...(!customMeetLink
          ? {
              conferenceData: {
                createRequest: {
                  requestId: `req-${Date.now()}`,
                  conferenceSolutionKey: { type: 'hangoutsMeet' },
                },
              },
            }
          : {}),
        reminders: {
          useDefault: false,
          overrides: [
            { method: 'email', minutes: 24 * 60 },
            { method: 'popup', minutes: 15 },
          ],
        },
      },
    });

    const eventId = event.data.id || '';
    const meetingLink =
      customMeetLink ||
      event.data.hangoutLink ||
      event.data.conferenceData?.entryPoints?.[0]?.uri ||
      'https://meet.google.com';

    return { eventId, meetingLink };
  } catch (error) {
    console.error('Failed to create Google Calendar Event:', error);
    throw new Error('Could not create appointment on Google Calendar. Please try a different slot or contact support.');
  }
}

/**
 * Deletes/cancels a scheduled event from the admin's connected Google Calendar
 * so the time slot is freed immediately on Google Calendar FreeBusy as well.
 */
export async function deleteGoogleCalendarEvent(eventId?: string): Promise<boolean> {
  if (!eventId || eventId.startsWith('mock_')) return false;
  const settings = await getSettings();
  const calendarClient = getGoogleCalendarClient(settings);
  if (!calendarClient) return false;

  try {
    await calendarClient.events.delete({
      calendarId: settings.google_calendar_id || 'primary',
      eventId,
      sendUpdates: 'all',
    });
    return true;
  } catch (err: any) {
    if (err?.code === 404 || err?.code === 410 || err?.status === 404 || err?.status === 410) {
      return true;
    }
    console.error('Failed to delete Google Calendar Event:', err);
    return false;
  }
}
