'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Calendar as CalendarIcon, Clock, ArrowLeft, ArrowRight, Loader2, AlertCircle, CheckCircle2, Lock } from 'lucide-react';
import { TimeSlot, Booking } from '@/types';
import { trackMetaEvent } from '@/lib/meta-pixel';
import { getCachedSlots, setCachedSlots, clearSlotsCache } from '@/lib/slotsClientCache';
import { FlagUS } from '@/components/ui/CountryFlags';

interface CalendarBookingStepProps {
  leadId: string;
  onSuccess: (booking: Booking) => void;
  onBack: () => void;
}

// Compute upcoming weekdays (Mon-Fri) accurately in the selected US timezone
function computeUpcomingWeekdays(
  count = 10,
  timeZone = 'America/New_York'
): { dateStr: string; display: string; dayName: string; fullDate: string }[] {
  const dates: { dateStr: string; display: string; dayName: string; fullDate: string }[] = [];

  // Anchor to today's calendar date in target US timezone
  const todayInTz = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const [y, m, d] = todayInTz.split('-').map(Number);
  // Step day-by-day using UTC noon to avoid DST edge issues
  let offset = 1;
  while (dates.length < count && offset < 30) {
    const dt = new Date(Date.UTC(y, m - 1, d + offset, 12, 0, 0));
    const day = dt.getUTCDay();
    if (day !== 0 && day !== 6) {
      const dateStr = dt.toISOString().split('T')[0];
      const dayName = dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
      const display = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const fullDate = dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
      dates.push({ dateStr, display, dayName, fullDate });
    }
    offset++;
  }
  return dates;
}

export const CalendarBookingStep: React.FC<CalendarBookingStepProps> = ({ leadId, onSuccess, onBack }) => {
  // Common US Business Timezones (Strictly US Only on Landing Page)
  const usTimezones = [
    { label: 'Eastern Time (ET)', short: 'Eastern', code: 'ET', value: 'America/New_York' },
    { label: 'Central Time (CT)', short: 'Central', code: 'CT', value: 'America/Chicago' },
    { label: 'Mountain Time (MT)', short: 'Mountain', code: 'MT', value: 'America/Denver' },
    { label: 'Pacific Time (PT)', short: 'Pacific', code: 'PT', value: 'America/Los_Angeles' },
  ];

  // Timezone state - Default to Eastern Time (US Standard)
  const [selectedTimezone, setSelectedTimezone] = useState<string>('America/New_York');

  // Compute upcoming US weekdays cleanly for selected timezone
  const availableDates = useMemo(() => computeUpcomingWeekdays(10, selectedTimezone), [selectedTimezone]);

  const [selectedDate, setSelectedDate] = useState<string>(() => availableDates[0]?.dateStr || '');
  const [slots, setSlots] = useState<TimeSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);
  const [bookingLoading, setBookingLoading] = useState<boolean>(false);
  const [bookingFailed, setBookingFailed] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const currentUsZone = usTimezones.find(t => t.value === selectedTimezone) || usTimezones[0];
  const activeDateInfo = availableDates.find(d => d.dateStr === selectedDate) || availableDates[0];

  // Keep selectedDate valid if timezone switches right around midnight
  useEffect(() => {
    if (availableDates.length > 0 && !availableDates.some(d => d.dateStr === selectedDate)) {
      setSelectedDate(availableDates[0].dateStr);
    }
  }, [availableDates, selectedDate]);

  // Live slot loader: shows cached slots immediately if available, and ALWAYS verifies live from server
  // so already-booked slots appear clearly as "Booked" beforehand and cannot trigger bad requests.
  const loadSlotsForDate = async (dateStr: string, tz: string, forceFresh = true) => {
    if (!dateStr) return;

    const cached = getCachedSlots(dateStr, tz);
    if (cached && cached.length > 0) {
      setSlots(cached);
    }

    setLoadingSlots(true);
    setError('');

    try {
      const url = `/api/availability?date=${dateStr}&timezone=${encodeURIComponent(tz)}${forceFresh ? '&fresh=true' : ''}`;
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json();

      if (res.ok && data.success) {
        const fetchedSlots: TimeSlot[] = data.slots || [];
        setCachedSlots(dateStr, tz, fetchedSlots);
        setSlots(fetchedSlots);

        // If previously selected slot was just booked by someone else, unselect it cleanly
        setSelectedSlot(prev => {
          if (!prev) return null;
          const match = fetchedSlots.find(s => s.start === prev.start);
          return match && match.available ? match : null;
        });
      } else {
        setError(data.error || 'Failed to fetch available slots.');
        if (!cached) setSlots([]);
      }
    } catch {
      setError('Could not connect to availability engine. Please try again.');
      if (!cached) setSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  };

  useEffect(() => {
    setSelectedSlot(null);
    setBookingFailed(false);
    loadSlotsForDate(selectedDate, selectedTimezone, true);
  }, [selectedDate, selectedTimezone]);

  const handleConfirmBooking = async () => {
    if (!selectedSlot || !selectedSlot.available) {
      setError('Please select an available appointment time.');
      return;
    }

    setBookingLoading(true);
    setBookingFailed(false);
    setError('');

    try {
      const res = await fetch('/api/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lead_id: leadId,
          start_time: selectedSlot.start,
          end_time: selectedSlot.end,
          prospect_timezone: selectedTimezone,
        }),
      });

      const data = await res.json();

      if (res.status === 409 || !res.ok || !data.success) {
        setBookingFailed(true);
        // Immediately mark slot as booked locally & refresh live availability
        const bookedStart = selectedSlot.start;
        setSlots(prev => prev.map(s => (s.start === bookedStart ? { ...s, available: false } : s)));
        setSelectedSlot(null);
        clearSlotsCache();
        await loadSlotsForDate(selectedDate, selectedTimezone, true);
        throw new Error(data.error || 'This slot was just reserved. Please pick another open time.');
      }

      // Immediately update local slot list so it shows Booked if user views again
      clearSlotsCache();
      trackMetaEvent(
        'Schedule',
        {
          content_name: 'JIT Helpdesk Confirmed Demo',
          lead_id: leadId,
          booking_id: data.booking.id,
        },
        data.booking.id
      );

      onSuccess(data.booking);
    } catch (err: any) {
      setBookingFailed(true);
      setError(err.message || 'Appointment could not be confirmed. Please select another available time.');
    } finally {
      setBookingLoading(false);
    }
  };

  const selectedSlotDisplayTime = selectedSlot
    ? new Date(selectedSlot.start).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: selectedTimezone,
      })
    : '';

  const openSlotsCount = slots.filter(s => s.available !== false).length;
  const bookedSlotsCount = slots.filter(s => s.available === false).length;

  return (
    <div className="p-3.5 sm:p-7">
      {/* Compact Header (Zero scroll on mobile) */}
      <div className="text-center mb-2.5 sm:mb-4">
        <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 shadow-2xs">
          <FlagUS className="w-3.5 h-2.5 rounded-xs" />
          <span>Step 3 of 3: Reserve Demo (US Schedule)</span>
        </span>
        <h3 className="text-base sm:text-2xl font-extrabold text-slate-900 mt-1.5 font-display leading-tight">
          Select Your Personalized Demo Time
        </h3>
        <p className="text-xs text-slate-500 mt-0.5 hidden sm:block">
          Live availability synced with our engineering schedule via Google Calendar.
        </p>
      </div>

      {/* General Error */}
      {error && !bookingFailed && (
        <div className="mb-2.5 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Booking Conflict Alert */}
      {bookingFailed && (
        <div className="mb-2.5 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs animate-in fade-in">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{error || 'Slot just got booked. Please pick another open time below.'}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setBookingFailed(false);
                setError('');
                loadSlotsForDate(selectedDate, selectedTimezone, true);
              }}
              className="px-2 py-0.5 rounded bg-amber-600 text-white font-bold text-[10px] cursor-pointer shrink-0"
            >
              Refresh
            </button>
          </div>
        </div>
      )}

      {/* Date & US Timezone Inline Row */}
      <div className="flex items-center justify-between mb-1.5 sm:mb-2 text-xs">
        <span className="font-bold text-slate-700 flex items-center gap-1">
          <CalendarIcon className="w-3.5 h-3.5 text-brand-700" />
          <span>Select Date:</span>
        </span>

        {/* Compact US Timezone Selector with Flag */}
        <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded-lg border border-slate-200 shadow-2xs">
          <FlagUS className="w-4 h-3 rounded-xs shrink-0 shadow-xs" />
          <select
            value={selectedTimezone}
            onChange={e => setSelectedTimezone(e.target.value)}
            className="text-[11px] font-bold text-slate-800 bg-transparent focus:outline-none cursor-pointer"
          >
            {usTimezones.map(tz => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Date Horizontal Picker */}
      <div className="mb-2.5 sm:mb-4">
        <div className="flex gap-1.5 sm:gap-2 overflow-x-auto pb-1.5 scrollbar-none snap-x -mx-1 px-1 sm:mx-0 sm:px-0">
          {availableDates.map(item => {
            const isSelected = selectedDate === item.dateStr;
            return (
              <button
                key={item.dateStr}
                type="button"
                onClick={() => setSelectedDate(item.dateStr)}
                className={`snap-start flex flex-col items-center justify-center min-w-[54px] sm:min-w-[68px] py-1.5 px-1 sm:py-2.5 sm:px-2 rounded-lg sm:rounded-xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-brand-700 text-white border-brand-700 shadow-sm'
                    : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
                }`}
              >
                <span className={`text-[9px] sm:text-[10px] font-bold uppercase tracking-wider ${isSelected ? 'text-[#d2f56d]' : 'text-slate-400'}`}>
                  {item.dayName}
                </span>
                <span className="text-xs sm:text-sm font-extrabold mt-0.2">
                  {item.display}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Available Slots Header + Available vs Booked Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <label className="text-[11px] sm:text-xs font-bold text-slate-700 flex items-center gap-1">
          <Clock className="w-3 h-3 text-brand-700" />
          <span>Time Slots ({currentUsZone.code}):</span>
          {!loadingSlots && slots.length > 0 && (
            <span className="text-[10px] font-semibold text-slate-500 ml-1">
              ({openSlotsCount} open{bookedSlotsCount > 0 ? ` · ${bookedSlotsCount} booked` : ''})
            </span>
          )}
        </label>

        <div className="flex items-center gap-2.5 text-[10px] font-semibold text-slate-500">
          {loadingSlots ? (
            <span className="text-[10px] text-slate-400 flex items-center gap-1 font-medium">
              <Loader2 className="w-2.5 h-2.5 animate-spin text-brand-700" /> Syncing live...
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500" /> Open
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-slate-300" /> Booked
              </span>
            </>
          )}
        </div>
      </div>

      {/* Available & Already-Booked Slots Grid */}
      <div className="mb-3 sm:mb-4">
        {loadingSlots && slots.length === 0 ? (
          <div className="py-10 flex flex-col items-center justify-center text-slate-400 text-xs">
            <Loader2 className="w-5 h-5 animate-spin text-brand-700 mb-1.5" />
            <span className="text-xs">Checking live availability...</span>
          </div>
        ) : slots.length === 0 ? (
          <div className="py-8 px-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
            No slots available on this date. Please pick another date above.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-2.5 max-h-[280px] sm:max-h-[340px] overflow-y-auto pr-1 overscroll-contain">
              {slots.map((slot, idx) => {
                const isAvailable = slot.available !== false;
                const isSelected = isAvailable && selectedSlot?.start === slot.start;
                const slotDate = new Date(slot.start);
                const usTime = slotDate.toLocaleTimeString('en-US', {
                  hour: 'numeric',
                  minute: '2-digit',
                  hour12: true,
                  timeZone: selectedTimezone,
                });

                if (!isAvailable) {
                  return (
                    <button
                      key={slot.start || idx}
                      type="button"
                      disabled
                      aria-disabled="true"
                      title={`${usTime} (${currentUsZone.code}) is already booked`}
                      className="min-h-[42px] sm:min-h-[46px] py-1.5 px-2 sm:py-2.5 sm:px-2.5 rounded-xl border border-slate-200 bg-slate-100/90 text-slate-400 text-center cursor-not-allowed flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 opacity-80"
                    >
                      <span className="font-bold text-xs sm:text-sm line-through decoration-slate-400">
                        {usTime}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded bg-rose-50 text-rose-600 border border-rose-200/80">
                        <Lock className="w-2.5 h-2.5" />
                        Booked
                      </span>
                    </button>
                  );
                }

                return (
                  <button
                    key={slot.start || idx}
                    type="button"
                    onClick={() => {
                      setSelectedSlot(slot);
                      setBookingFailed(false);
                      setError('');
                    }}
                    className={`min-h-[42px] sm:min-h-[46px] py-1.5 px-2 sm:py-2.5 sm:px-2.5 rounded-xl border transition-all text-center cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 ${
                      isSelected
                        ? 'bg-brand-700 text-white border-brand-700 shadow-md ring-2 ring-[#d2f56d]'
                        : 'bg-white hover:border-brand-400 border-slate-200 text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <span className="font-extrabold text-xs sm:text-sm">
                      {usTime}
                    </span>
                    <span
                      className={`text-[9px] font-bold px-1 rounded ${
                        isSelected ? 'bg-white/20 text-[#d2f56d]' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {currentUsZone.code}
                    </span>
                  </button>
                );
              })}
            </div>

            {openSlotsCount === 0 && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-center text-[11px] font-semibold text-amber-900">
                All slots on this date are already booked. Please select another date above.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Selected Slot Highlight Banner */}
      {selectedSlot && (
        <div className="mb-2.5 sm:mb-3 p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] sm:text-xs font-bold flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-1.5 truncate">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">
              {activeDateInfo?.fullDate} · {selectedSlotDisplayTime} ({currentUsZone.code})
            </span>
          </div>
          <span className="text-[9px] uppercase tracking-wider text-emerald-700 bg-emerald-100 px-1.5 py-0.2 rounded font-black shrink-0">
            Selected
          </span>
        </div>
      )}

      {/* Controls */}
      <div className="pt-2 sm:pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 flex items-center justify-center gap-1 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3 h-3" />
          <span>Back</span>
        </button>

        <button
          type="button"
          disabled={!selectedSlot || !selectedSlot.available || bookingLoading}
          onClick={handleConfirmBooking}
          className="cta-glow-btn flex-1 sm:flex-initial min-h-[42px] sm:min-h-[44px] px-5 py-2 rounded-full text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:pointer-events-none shadow-md"
        >
          {bookingLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Reserving...</span>
            </>
          ) : (
            <>
              <span>Confirm Demo</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>
    </div>
  );
};
