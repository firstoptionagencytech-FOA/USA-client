import { google } from 'googleapis';
import { Booking, Lead } from '@/types';
import { getSettings } from './storage';
import { createGoogleOAuthClient } from './calendar';

export type ReminderStage = 'instant' | '24h' | '5h' | '1h' | '5m';

function getGmailClient(settings?: any) {
  const oauth2Client = createGoogleOAuthClient(settings);
  if (!oauth2Client) return null;
  return google.gmail({ version: 'v1', auth: oauth2Client });
}

function encodeSubjectUtf8(subject: string): string {
  return `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
}

function buildRawMimeEmail(params: {
  from: string;
  to: string;
  subject: string;
  html: string;
}): string {
  const lines = [
    `From: ${params.from}`,
    `To: ${params.to}`,
    `Subject: ${encodeSubjectUtf8(params.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(params.html, 'utf8').toString('base64'),
  ];
  return Buffer.from(lines.join('\r\n'), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Formats a booking's date and time strictly in the prospect's selected US timezone.
 */
export function formatBookingForProspect(booking: Booking) {
  const start = new Date(booking.meeting_start);
  const tz = booking.prospect_timezone || 'America/New_York';

  const dateFormatted = start.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: tz,
  });

  const timeFormatted = start.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
    timeZone: tz,
  });

  return { dateFormatted, timeFormatted, timeZone: tz };
}

function renderEmailCopy(stage: ReminderStage, lead: Lead, booking: Booking) {
  const { dateFormatted, timeFormatted } = formatBookingForProspect(booking);
  const firstName = (lead.full_name || 'there').trim().split(/\s+/)[0];
  const meetUrl = booking.meeting_link || 'https://meet.google.com';

  const copyByStage: Record<
    ReminderStage,
    { subject: string; badge: string; headline: string; intro: string; ctaLabel: string }
  > = {
    instant: {
      subject: `Confirmed: Your JIT Helpdesk Demo — ${dateFormatted} at ${timeFormatted}`,
      badge: 'Demo Confirmed',
      headline: `You're All Set, ${firstName}!`,
      intro:
        'Your personalized walkthrough of JIT Helpdesk (your own branded iOS & Android app, client web portal, and owner dashboard) is locked in.',
      ctaLabel: 'Google Meet Link (Save for Call)',
    },
    '24h': {
      subject: `Reminder: Your JIT Helpdesk Demo is Tomorrow at ${timeFormatted}`,
      badge: '24-Hour Reminder',
      headline: `See You Tomorrow, ${firstName}`,
      intro:
        'Just a quick reminder that your personalized JIT Helpdesk demo is scheduled for tomorrow. Here are your session details and direct meeting link.',
      ctaLabel: 'View Google Meet Link',
    },
    '5h': {
      subject: `Today at ${timeFormatted}: Your JIT Helpdesk Demo`,
      badge: '5-Hour Reminder',
      headline: `Your Demo Is Today at ${timeFormatted}`,
      intro:
        'We are looking forward to showing you how your IT business can launch its own branded mobile app and client portal in days—not months.',
      ctaLabel: 'Access Google Meet Room',
    },
    '1h': {
      subject: `Starting in 1 Hour: JIT Helpdesk Demo (${timeFormatted})`,
      badge: 'Starts in 1 Hour',
      headline: `1 Hour Until Your Personalized Demo`,
      intro:
        'Your walkthrough begins in 60 minutes. Keep this link handy so you can jump straight into the session on time.',
      ctaLabel: 'Join Google Meet',
    },
    '5m': {
      subject: `Starting in 5 Minutes: Join Your JIT Helpdesk Demo`,
      badge: 'Starting Now · 5 Mins',
      headline: `We're Ready for You, ${firstName}!`,
      intro:
        'Your JIT Helpdesk live demo starts in 5 minutes. Click the button below to join your Google Meet room right away.',
      ctaLabel: 'Join Google Meet Now',
    },
  };

  const c = copyByStage[stage];

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:#f6f6ef;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#182c26;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f6f6ef;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border-radius:20px;border:1px solid #dce3d4;overflow:hidden;box-shadow:0 12px 32px rgba(24,44,38,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#11201b 0%,#182c26 55%,#274c3b 100%);padding:26px 28px;text-align:left;">
              <div style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:#d2f56d;color:#182c26;font-size:11px;font-weight:800;letter-spacing:0.6px;text-transform:uppercase;margin-bottom:12px;">
                ${c.badge}
              </div>
              <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:800;color:#ffffff;">
                ${c.headline}
              </h1>
              <p style="margin:6px 0 0;font-size:12px;color:#dce3d4;font-weight:600;">
                JIT Helpdesk · Jewar International Technologies
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px;">
              <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#3f4d43;">
                ${c.intro}
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f6f6ef;border:1px solid #dce3d4;border-radius:14px;margin-bottom:22px;">
                <tr>
                  <td style="padding:16px 18px;">
                    <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.6px;color:#61705f;font-weight:700;margin-bottom:4px;">Date</div>
                    <div style="font-size:14px;font-weight:800;color:#182c26;margin-bottom:12px;">${dateFormatted}</div>
                    <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.6px;color:#61705f;font-weight:700;margin-bottom:4px;">Time (Your Local Time)</div>
                    <div style="font-size:14px;font-weight:800;color:#182c26;margin-bottom:12px;">${timeFormatted} · 30 Minutes</div>
                    <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.6px;color:#61705f;font-weight:700;margin-bottom:4px;">Meeting Room</div>
                    <a href="${meetUrl}" style="font-size:13px;font-weight:700;color:#274c3b;word-break:break-all;text-decoration:underline;">${meetUrl}</a>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" width="100%">
                <tr>
                  <td align="center">
                    <a href="${meetUrl}" target="_blank" style="display:inline-block;padding:14px 28px;border-radius:999px;background-color:#182c26;color:#d2f56d;font-size:14px;font-weight:800;text-decoration:none;border:1px solid #274c3b;">
                      ${c.ctaLabel} →
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:22px 0 0;font-size:12px;line-height:1.5;color:#61705f;text-align:center;">
                Have questions before we meet? Simply reply directly to this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();

  return { subject: c.subject, html };
}

/**
 * Sends a transactional booking or reminder email directly via the Admin's connected Gmail OAuth account.
 * Fails softly if Gmail send permission hasn't been granted yet so booking flow is never blocked.
 */
export async function sendBookingEmail(params: {
  booking: Booking;
  lead: Lead;
  stage: ReminderStage;
}): Promise<{ sent: boolean; error?: string }> {
  const { booking, lead, stage } = params;

  try {
    const settings = await getSettings();
    if (settings.email_automations_enabled === false) {
      return { sent: false, error: 'Email automations disabled in settings' };
    }

    const gmail = getGmailClient(settings);
    if (!gmail) {
      return { sent: false, error: 'Google OAuth not connected' };
    }

    const senderEmail = settings.google_calendar_id && settings.google_calendar_id.includes('@')
      ? settings.google_calendar_id
      : 'me';

    const fromHeader =
      senderEmail === 'me'
        ? 'JIT Helpdesk Demo Team'
        : `JIT Helpdesk <${senderEmail}>`;

    const { subject, html } = renderEmailCopy(stage, lead, booking);
    const raw = buildRawMimeEmail({
      from: fromHeader,
      to: lead.email,
      subject,
      html,
    });

    await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw },
    });

    return { sent: true };
  } catch (err: any) {
    const msg = err?.message || 'Gmail send failed';
    console.warn(`[Email Automation] (${stage}) skipped/failed:`, msg);
    return { sent: false, error: msg };
  }
}
