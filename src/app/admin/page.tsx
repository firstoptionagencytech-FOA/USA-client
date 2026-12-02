'use client';

import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Users,
  Calendar,
  CalendarDays,
  ClipboardCheck,
  Settings,
  Search,
  Filter,
  RefreshCw,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  X,
  Phone,
  Mail,
  Building,
  CheckCircle2,
  Clock,
  AlertCircle,
  Video,
  Save,
  Globe,
  Sliders,
  Layers,
  ChevronDown,
  TrendingUp,
  Headphones,
  ShieldCheck,
  Menu,
  Sparkles,
  ArrowRight,
  Copy,
  List,
  Check,
  LogOut,
  Loader2,
  Trash2,
  RotateCcw,
  FileText
} from 'lucide-react';
import Link from 'next/link';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { AdminLoginGate } from '@/components/admin/AdminLoginGate';
import { Lead, Booking, AdminSettings, LeadStatus } from '@/types';
import { FlagUS, FlagIN, FlagGB, FlagGlobe, getTimezoneFlag } from '@/components/ui/CountryFlags';
import { TimePickerAmPm } from '@/components/ui/TimePickerAmPm';

type AdminTab = 'overview' | 'leads' | 'meetings' | 'survey_config' | 'settings';

export default function AdminDashboardPage() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [adminUser, setAdminUser] = useState<{ email?: string; uid?: string; authType: string } | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [leadCategoryFilter, setLeadCategoryFilter] = useState<'all' | 'form_only' | 'booked' | 'trash'>('all');
  const [leadToDelete, setLeadToDelete] = useState<Lead | null>(null);
  const [deletingLead, setDeletingLead] = useState<boolean>(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<LeadStatus>('new');
  const [settingsDraft, setSettingsDraft] = useState<Partial<AdminSettings>>({});
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [toastMessage, setToastMessage] = useState<string>('');

  // Interactive Calendar State (defaults dynamically to current month & date)
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [calendarViewMode, setCalendarViewMode] = useState<'grid' | 'agenda'>('grid');
  const [adminViewTimezone, setAdminViewTimezone] = useState<string>('Asia/Kolkata'); // Default to India Standard Time (IST) as requested
  const [currentOrigin, setCurrentOrigin] = useState<string>('http://localhost:3001');
  const [prodDomainDraft, setProdDomainDraft] = useState<string>('https://jewarinternational.vercel.app');

  // Verify Session & Auth Listener
  useEffect(() => {
    if (typeof window !== 'undefined') {
      setCurrentOrigin(window.location.origin);
    }
    // 1. Check local session
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('deskora_admin_session');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed && (parsed.uid || parsed.email)) {
            setAdminUser(parsed);
            setIsAuthenticated(true);
          }
        } catch (e) {
          console.warn('Session parse error:', e);
        }
      }
    }

    // 2. Firebase Auth State Listener (automatically syncs HttpOnly session cookie)
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          const idToken = await user.getIdToken();
          await fetch('/api/admin/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
          });
        } catch {
          // ignore
        }
        const info = { email: user.email || 'Admin', uid: user.uid, authType: 'firebase_auth' };
        setAdminUser(info);
        setIsAuthenticated(true);
        if (typeof window !== 'undefined') {
          localStorage.setItem('deskora_admin_session', JSON.stringify(info));
        }
      }
      setAuthChecking(false);
    });

    return () => unsubscribe();
  }, []);

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (e) {
      console.warn('SignOut error:', e);
    }
    try {
      await fetch('/api/admin/session', { method: 'DELETE' });
    } catch {
      // ignore
    }
    if (typeof window !== 'undefined') {
      localStorage.removeItem('deskora_admin_session');
    }
    setIsAuthenticated(false);
    setAdminUser(null);
    showToast('Securely signed out of admin dashboard.');
  };

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [leadsRes, settingsRes, bookingsRes] = await Promise.all([
        fetch('/api/leads', { cache: 'no-store' }),
        fetch('/api/admin/settings', { cache: 'no-store' }),
        fetch('/api/admin/bookings', { cache: 'no-store' }),
      ]);

      if (leadsRes.status === 401 || settingsRes.status === 401 || bookingsRes.status === 401) {
        if (typeof window !== 'undefined') {
          localStorage.removeItem('deskora_admin_session');
        }
        setIsAuthenticated(false);
        setAdminUser(null);
        return;
      }

      const leadsData = await leadsRes.json();
      const settingsData = await settingsRes.json();
      const bookingsData = await bookingsRes.json();

      if (leadsData.success) {
        setLeads(leadsData.leads || []);
      }
      if (settingsData.success) {
        setSettings(settingsData.settings);
        setSettingsDraft(settingsData.settings);
      }
      if (bookingsData.success) {
        setBookings(bookingsData.bookings || []);
        if (bookingsData.bookings?.length > 0) {
          setSelectedBooking(bookingsData.bookings[0]);
        }
      }
    } catch (err) {
      console.error('Failed to load CRM data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateBookingStatus = async (bookingId: string, status: Booking['status']) => {
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (data.success) {
        setBookings(prev => prev.map(b => (b.id === bookingId ? { ...b, status } : b)));
        if (selectedBooking?.id === bookingId) {
          setSelectedBooking(prev => (prev ? { ...prev, status } : null));
        }
        if (status === 'cancelled') {
          showToast(
            data.googleCalendarRemoved
              ? 'Meeting cancelled & removed from Google Calendar!'
              : 'Meeting cancelled in CRM (slot freed).'
          );
        } else {
          showToast(`Meeting status marked as ${status}.`);
        }
      }
    } catch (e) {
      console.error('Failed to update booking status:', e);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      loadAllData();

      // Check for OAuth callback status
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('calendar') === 'connected') {
          showToast('Google Calendar connected successfully! Real-time sync is now active.');
        } else if (urlParams.get('error') === 'missing_credentials') {
          showToast('Please enter your Google Client ID and Secret below, then click Connect.');
        } else if (urlParams.get('error')) {
          showToast(`Google Calendar Auth Notice: ${urlParams.get('error')}`);
        }
      }
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (selectedLead) {
      setNotesDraft(selectedLead.internal_notes || '');
      setStatusDraft(selectedLead.status);
    }
  }, [selectedLead]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  // Active Bookings (Strictly exclude cancelled meetings & appointments of deleted leads)
  const activeBookings = bookings.filter(b => {
    if (b.status === 'cancelled') return false;
    const leadObj = b.lead || leads.find(l => l.id === b.lead_id);
    if (leadObj?.is_deleted) return false;
    return true;
  });

  // Helper to determine if a lead has a confirmed booking
  const isLeadBooked = (l: Lead) => l.status === 'meeting_booked' || activeBookings.some(b => b.lead_id === l.id);

  // Active vs Soft-Deleted Leads
  const activeLeads = leads.filter(l => !l.is_deleted);
  const deletedLeads = leads.filter(l => Boolean(l.is_deleted));

  // Break active leads into Booked vs Form Filled Only (No Meeting)
  const bookedLeads = activeLeads.filter(isLeadBooked);
  const formOnlyLeads = activeLeads.filter(l => !isLeadBooked(l));

  // Metrics
  const totalLeads = activeLeads.length;
  const newLeads = activeLeads.filter(l => l.status === 'new').length;
  const qualifiedLeads = activeLeads.filter(l => l.is_qualified || l.status === 'qualified').length;
  const unqualifiedLeads = activeLeads.filter(l => !l.is_qualified || l.status === 'unqualified').length;
  const bookedMeetings = bookedLeads.length;
  const formOnlyCount = formOnlyLeads.length;
  const completedMeetings = activeLeads.filter(l => l.status === 'meeting_completed').length;
  const deletedCount = deletedLeads.length;

  // Filtered Leads
  const filteredLeads = leads.filter(l => {
    // 1. Category Filter:
    if (leadCategoryFilter === 'trash') {
      if (!l.is_deleted) return false;
    } else {
      if (l.is_deleted) return false;
      if (leadCategoryFilter === 'form_only' && isLeadBooked(l)) return false;
      if (leadCategoryFilter === 'booked' && !isLeadBooked(l)) return false;
    }

    // 2. Text Search:
    const matchesSearch =
      l.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (l.phone || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (l.company_name || '').toLowerCase().includes(searchQuery.toLowerCase());

    // 3. Status Filter:
    const matchesStatus = statusFilter === 'all' || l.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  // Soft Delete Lead Handler
  const handleSoftDeleteLead = async (leadId: string) => {
    setDeletingLead(true);
    try {
      const res = await fetch(`/api/admin/leads/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          is_deleted: true,
          deleted_at: new Date().toISOString(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setLeads(prev => prev.map(l => (l.id === leadId ? { ...l, is_deleted: true, deleted_at: new Date().toISOString() } : l)));
        setBookings(prev => prev.map(b => (b.lead_id === leadId ? { ...b, status: 'cancelled' } : b)));
        if (selectedLead?.id === leadId) {
          setSelectedLead(null);
        }
        if (selectedBooking?.lead_id === leadId) {
          setSelectedBooking(null);
        }
        setLeadToDelete(null);
        showToast('Lead moved to Deleted section safely.');
      } else {
        showToast('Failed to delete lead: ' + (data.error || 'Unknown error'));
      }
    } catch (e) {
      console.error(e);
      showToast('Error moving lead to deleted section.');
    } finally {
      setDeletingLead(false);
    }
  };

  // Restore Soft-Deleted Lead Handler
  const handleRestoreLead = async (leadId: string) => {
    try {
      const res = await fetch(`/api/admin/leads/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          is_deleted: false,
          deleted_at: null,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setLeads(prev => prev.map(l => (l.id === leadId ? { ...l, is_deleted: false, deleted_at: undefined } : l)));
        showToast('Lead restored back to active list!');
      } else {
        showToast('Failed to restore lead: ' + (data.error || 'Unknown error'));
      }
    } catch (e) {
      console.error(e);
      showToast('Error restoring lead.');
    }
  };

  // Send Test Reminder Email Handler
  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    try {
      const res = await fetch('/api/admin/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Test email sent! Check your Inbox.');
      } else {
        showToast('Test Email Error: ' + (data.error || 'Enable Gmail API & Allow Gmail Send first.'));
      }
    } catch {
      showToast('Failed to send test email.');
    } finally {
      setSendingTestEmail(false);
    }
  };

  // Update Lead Status & Notes
  const handleSaveLeadProfile = async () => {
    if (!selectedLead) return;
    setSavingNotes(true);
    try {
      const res = await fetch(`/api/admin/leads/${selectedLead.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: statusDraft,
          internal_notes: notesDraft,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setSelectedLead(data.lead);
        setLeads(prev => prev.map(l => (l.id === data.lead.id ? data.lead : l)));
        showToast('Lead status & notes updated successfully.');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSavingNotes(false);
    }
  };

  // Update Settings
  const handleSaveSettings = async (override?: Partial<AdminSettings>) => {
    setSettingsSaving(true);
    const toSave = { ...settingsDraft, ...(override || {}) };
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toSave),
      });
      const data = await res.json();
      if (data.success) {
        setSettings(data.settings);
        setSettingsDraft(data.settings);
        showToast('Configuration updated and saved.');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSettingsSaving(false);
    }
  };

  // 5 Official Survey Questions Details
  const allSurveyQuestions = [
    {
      num: 1,
      key: 'business_type',
      question: 'What type of business do you operate?',
      description: 'Filters for commercial customer-facing IT service companies vs internal IT departments.',
      options: [
        'IT support / Managed IT services',
        'Computer repair / Onsite IT services',
        'Independent IT consultant',
        'Internal corporate IT department (Hard Disqualifier)',
        'Other',
      ],
      in3Mode: true,
    },
    {
      num: 2,
      key: 'role',
      question: 'What is your role within the company?',
      description: 'Identifies decision-makers (Owner/Founder, Partner, Director) vs operational managers.',
      options: [
        'Owner / Founder',
        'Partner / Director',
        'Operations / Support Manager',
        'Other',
      ],
      in3Mode: false,
    },
    {
      num: 3,
      key: 'serving_paying_clients',
      question: 'Do you currently serve paying IT support customers?',
      description: 'Critical gate: JIT Helpdesk is tailored for businesses with active customer ticketing.',
      options: [
        'Yes, regularly (+30 pts)',
        'Yes, occasionally (+15 pts)',
        'Not yet (Hard Disqualifier)',
      ],
      in3Mode: true,
    },
    {
      num: 4,
      key: 'budget_fit',
      question: 'Is $400 setup + $200/month within your budget?',
      description: 'Budget confirmation for full mobile app, portal, dashboard, and unlimited agents.',
      options: [
        'Yes (+30 pts)',
        'Possibly, after a demo (+20 pts)',
        'No (Hard Disqualifier)',
      ],
      in3Mode: true,
    },
    {
      num: 5,
      key: 'timeline',
      question: 'When are you considering implementation?',
      description: 'Determines onboarding urgency and engineering capacity allocation.',
      options: [
        'Within 30 days (+15 pts)',
        'Within 1–3 months (+10 pts)',
        'Later / researching (+5 pts)',
      ],
      in3Mode: false,
    },
  ];

  // 1. Loading screen while checking authentication session
  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#0e1b17] flex flex-col items-center justify-center p-4 font-sans">
        <div className="w-14 h-14 rounded-2xl bg-[#182c26] border border-[#274c3b] flex items-center justify-center mb-3 shadow-xl p-2.5 animate-pulse">
          <img src="/brand/jewar_emblem.png" alt="Logo" className="w-full h-full object-contain" />
        </div>
        <div className="flex items-center gap-2 text-xs font-bold text-[#d2f56d]">
          <Loader2 className="w-4 h-4 animate-spin text-[#d2f56d]" />
          <span>Verifying security credentials...</span>
        </div>
      </div>
    );
  }

  // 2. Unauthenticated: render the secure login gate
  if (!isAuthenticated) {
    return (
      <AdminLoginGate
        onAuthenticated={(info) => {
          setAdminUser(info);
          setIsAuthenticated(true);
          showToast(`Welcome back, ${info.email || 'Admin'}!`);
        }}
      />
    );
  }

  return (
    <div className="h-screen w-full max-w-full overflow-hidden bg-[#182c26] text-slate-800 flex flex-col lg:flex-row font-sans">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2 border border-slate-700 animate-in slide-in-from-top-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* MOBILE TOPBAR */}
      <div className="lg:hidden bg-[#182c26] text-white px-4 py-3 flex items-center justify-between sticky top-0 z-40 border-b border-slate-800 w-full max-w-full overflow-hidden shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 shrink-0 flex items-center justify-center">
            <img
              src="/brand/jewar_emblem.png"
              alt="Jewar Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="font-extrabold text-sm font-display tracking-tight">JIT Helpdesk CRM</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSignOut}
            title="Sign Out"
            className="p-1.5 rounded-lg bg-rose-500/20 text-rose-300 hover:text-white border border-rose-500/30"
          >
            <LogOut className="w-4 h-4" />
          </button>
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* LEFT EXECUTIVE SIDEBAR (Fixed & Beautifully Arranged)    */}
      {/* ======================================================== */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 sm:w-72 bg-[#182c26] text-slate-200 flex flex-col justify-between transition-transform duration-300 lg:translate-x-0 lg:static lg:h-full lg:shrink-0 border-r border-slate-800/80 shadow-2xl ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        
        {/* Top Branding */}
        <div>
          <div className="p-5 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 shrink-0 flex items-center justify-center p-1 rounded-xl bg-white/10 border border-white/20 shadow-md">
                <img
                  src="/brand/jewar_emblem.png"
                  alt="Jewar Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <h2 className="text-sm font-black text-white font-display tracking-tight leading-tight">
                  JIT HELPDESK
                </h2>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-[10px] text-[#d2f56d]/90 font-bold">Jewar Technologies</span>
                </div>
              </div>
            </div>

            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Links */}
          <div className="p-3.5 space-y-6">
            
            {/* Group 1: Pipeline */}
            <div>
              <div className="px-3 mb-2 text-[10px] font-extrabold uppercase tracking-wider text-[#dce3d4]/60">
                Pipeline Management
              </div>
              <nav className="space-y-1">
                
                {/* 1. Overview */}
                <button
                  onClick={() => {
                    setActiveTab('overview');
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'overview'
                      ? 'bg-[#274c3b] text-[#d2f56d] border-l-2 border-[#d2f56d] shadow-md shadow-[#0b1512]/50'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <LayoutDashboard className="w-4 h-4 text-[#d2f56d]" />
                    <span>Overview Dashboard</span>
                  </div>
                  <span className="text-[10px] bg-slate-800 px-1.5 py-0.5 rounded text-slate-300">
                    Live
                  </span>
                </button>

                {/* 2. All Leads */}
                <button
                  onClick={() => {
                    setActiveTab('leads');
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'leads'
                      ? 'bg-[#274c3b] text-[#d2f56d] border-l-2 border-[#d2f56d] shadow-md shadow-[#0b1512]/50'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Users className="w-4 h-4 text-[#d2f56d]" />
                    <span>All Leads & Prospects</span>
                  </div>
                  <span className="text-[10px] font-black bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full border border-slate-700">
                    {totalLeads}
                  </span>
                </button>

                {/* 3. Demo Meetings */}
                <button
                  onClick={() => {
                    setActiveTab('meetings');
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'meetings'
                      ? 'bg-[#274c3b] text-[#d2f56d] border-l-2 border-[#d2f56d] shadow-md shadow-[#0b1512]/50'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Calendar className="w-4 h-4 text-[#d2f56d]" />
                    <span>Demo Appointments</span>
                  </div>
                  {bookedMeetings > 0 && (
                    <span className="text-[10px] font-black bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/30">
                      {bookedMeetings} Booked
                    </span>
                  )}
                </button>

              </nav>
            </div>

            {/* Group 2: Funnel Architecture */}
            <div>
              <div className="px-3 mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                Funnel & Qualification
              </div>
              <nav className="space-y-1">
                
                {/* 4. Survey Config (3 vs 5 questions) */}
                <button
                  onClick={() => {
                    setActiveTab('survey_config');
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'survey_config'
                      ? 'bg-[#274c3b] text-[#d2f56d] border-l-2 border-[#d2f56d] shadow-md shadow-[#0b1512]/50'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <ClipboardCheck className="w-4 h-4 text-[#d2f56d]" />
                    <span>Survey Engine (3 vs 5)</span>
                  </div>
                  <span className="text-[9px] uppercase font-bold text-emerald-400 bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-500/30">
                    {settings?.survey_mode === '3_questions' ? '3 Qs' : '5 Qs'}
                  </span>
                </button>

                {/* 5. Calendar & Settings */}
                <button
                  onClick={() => {
                    setActiveTab('settings');
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'settings'
                      ? 'bg-[#274c3b] text-[#d2f56d] border-l-2 border-[#d2f56d] shadow-md shadow-[#0b1512]/50'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Settings className="w-4 h-4 text-[#d2f56d]" />
                    <span>Calendar & Settings</span>
                  </div>
                </button>

              </nav>
            </div>

            {/* Group 3: External */}
            <div>
              <div className="px-3 mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                Live Site
              </div>
              <Link
                href="/"
                target="_blank"
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-slate-300 hover:bg-slate-800/70 hover:text-white transition-all"
              >
                <div className="flex items-center gap-2.5">
                  <ExternalLink className="w-4 h-4 text-slate-400" />
                  <span>View Landing Page</span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 opacity-60" />
              </Link>
            </div>

          </div>
        </div>

        {/* Bottom Authenticated Admin User Box */}
        <div className="p-4 border-t border-slate-800/80 bg-[#060911] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-8 h-8 rounded-full bg-[#274c3b] text-[#d2f56d] border border-[#d2f56d]/30 font-black text-xs flex items-center justify-center shrink-0">
              {adminUser?.email ? adminUser.email.substring(0, 2).toUpperCase() : 'AD'}
            </div>
            <div className="overflow-hidden">
              <div className="text-xs font-bold text-white truncate">
                {adminUser?.email || 'Authorized Admin'}
              </div>
              <div className="text-[10px] text-emerald-400 font-bold truncate">
                Administrator Session
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            title="Secure Sign Out"
            className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-white/10 hover:border-rose-500/30 transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

      </aside>

      {/* ======================================================== */}
      {/* MAIN CONTENT WORKSPACE                                  */}
      {/* ======================================================== */}
      <div className="flex-1 min-h-0 w-full max-w-full overflow-y-auto overflow-x-hidden flex flex-col min-w-0 bg-[#F1F5F9]">
        
        {/* Workspace Top Header Bar */}
        <header className="bg-white border-b border-slate-200/80 px-4 sm:px-6 py-3 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 sticky top-0 z-30 shadow-2xs w-full max-w-full shrink-0">
          <div>
            <h1 className="text-base sm:text-lg font-black text-slate-900 font-display capitalize truncate">
              {activeTab === 'overview' && 'Executive Pipeline & Funnel Overview'}
              {activeTab === 'leads' && 'Prospective Lead Directory & Survey Records'}
              {activeTab === 'meetings' && 'Google Calendar Confirmed Demo Schedule'}
              {activeTab === 'survey_config' && 'Qualification Survey Configuration (3 vs 5 Questions)'}
              {activeTab === 'settings' && 'Calendar Availability & Platform Settings'}
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              US Market MSP Campaign · Jewar International Technologies
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={loadAllData}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-brand-700' : ''}`} />
              <span>Refresh Data</span>
            </button>

            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Google Calendar Active</span>
            </span>
          </div>
        </header>

        {/* Content Body Container */}
        <div className="p-3 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 max-w-7xl w-full mx-auto overflow-x-hidden">
          
          {/* TAB 1: OVERVIEW DASHBOARD */}
          {activeTab === 'overview' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              
              {/* Top 6 KPI Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
                <div
                  onClick={() => { setActiveTab('leads'); setLeadCategoryFilter('all'); }}
                  className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs cursor-pointer hover:border-[#274c3b] transition-all"
                >
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Active</span>
                  <div className="text-2xl font-black text-slate-900 mt-1 font-display">{totalLeads}</div>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Active Leads</span>
                </div>

                <div
                  onClick={() => { setActiveTab('leads'); setLeadCategoryFilter('form_only'); }}
                  className="bg-amber-50/50 rounded-2xl p-4 border border-amber-300 shadow-xs cursor-pointer hover:border-amber-500 hover:scale-[1.02] transition-all"
                >
                  <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider block flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 text-amber-600" /> Form Only
                  </span>
                  <div className="text-2xl font-black text-amber-900 mt-1 font-display">{formOnlyCount}</div>
                  <span className="text-[10px] text-amber-700 font-bold mt-0.5 block">No Meeting Booked</span>
                </div>

                <div
                  onClick={() => { setActiveTab('leads'); setLeadCategoryFilter('booked'); }}
                  className="bg-emerald-50/40 rounded-2xl p-4 border border-emerald-200 shadow-xs cursor-pointer hover:border-emerald-400 hover:scale-[1.02] transition-all"
                >
                  <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-emerald-600" /> Demos Booked
                  </span>
                  <div className="text-2xl font-black text-emerald-900 mt-1 font-display">{bookedMeetings}</div>
                  <span className="text-[10px] text-emerald-700 font-bold mt-0.5 block">Google Cal Synced</span>
                </div>

                <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
                  <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider block">Qualified</span>
                  <div className="text-2xl font-black text-emerald-600 mt-1 font-display">{qualifiedLeads}</div>
                  <span className="text-[10px] text-emerald-600 mt-0.5 block">Cleared Survey Gates</span>
                </div>

                <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Unqualified</span>
                  <div className="text-2xl font-black text-slate-500 mt-1 font-display">{unqualifiedLeads}</div>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Alternative Path</span>
                </div>

                <div
                  onClick={() => { setActiveTab('leads'); setLeadCategoryFilter('trash'); }}
                  className="bg-slate-50 rounded-2xl p-4 border border-slate-200 shadow-xs cursor-pointer hover:border-rose-300 transition-all"
                >
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block flex items-center gap-1">
                    <Trash2 className="w-3 h-3 text-slate-400" /> Deleted Section
                  </span>
                  <div className="text-2xl font-black text-slate-600 mt-1 font-display">{deletedCount}</div>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Safely Preserved</span>
                </div>
              </div>

              {/* Funnel Pipeline Visual Stage */}
              <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 font-display">
                      Conversion Funnel Progression
                    </h3>
                    <p className="text-xs text-slate-500">
                      Step-by-step visitor progression from contact submission to confirmed appointment.
                    </p>
                  </div>
                  <span className="text-xs font-bold text-brand-700 bg-pink-50 px-3 py-1 rounded-full border border-pink-200">
                    Primary KPI: Cost Per Booked Demo
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Step 1: Contact Form</span>
                    <div className="text-lg font-black text-slate-900 mt-0.5">{totalLeads} Leads</div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full mt-2">
                      <div className="w-full h-full bg-slate-700 rounded-full" />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Step 2: Survey Taken</span>
                    <div className="text-lg font-black text-slate-900 mt-0.5">{qualifiedLeads + unqualifiedLeads} Completed</div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full mt-2">
                      <div
                        className="h-full bg-[#274c3b] rounded-full"
                        style={{ width: totalLeads > 0 ? `${((qualifiedLeads + unqualifiedLeads) / totalLeads) * 100}%` : '0%' }}
                      />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Step 3: Qualified</span>
                    <div className="text-lg font-black text-emerald-600 mt-0.5">{qualifiedLeads} Passed</div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full mt-2">
                      <div
                        className="h-full bg-emerald-600 rounded-full"
                        style={{ width: totalLeads > 0 ? `${(qualifiedLeads / totalLeads) * 100}%` : '0%' }}
                      />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-pink-50 border border-pink-200">
                    <span className="text-[10px] font-bold uppercase text-brand-700">Step 4: Booked Demo</span>
                    <div className="text-lg font-black text-brand-900 mt-0.5">{bookedMeetings} Scheduled</div>
                    <div className="w-full h-1.5 bg-pink-200 rounded-full mt-2">
                      <div
                        className="h-full bg-brand-700 rounded-full"
                        style={{ width: totalLeads > 0 ? `${(bookedMeetings / totalLeads) * 100}%` : '0%' }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Two Column Grid: Upcoming Demos & Recent Inbound */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                
                {/* Upcoming Scheduled Demos */}
                <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-brand-700" />
                        <h3 className="text-sm font-extrabold text-slate-900">Upcoming Demo Appointments</h3>
                      </div>
                      <button
                        onClick={() => setActiveTab('meetings')}
                        className="text-xs font-bold text-brand-700 hover:underline"
                      >
                        View All ({bookedMeetings}) →
                      </button>
                    </div>

                    <div className="space-y-3">
                      {activeLeads.filter(l => isLeadBooked(l)).slice(0, 3).length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                          No demo meetings currently scheduled.
                        </div>
                      ) : (
                        activeLeads
                          .filter(l => isLeadBooked(l))
                          .slice(0, 3)
                          .map(lead => (
                            <div
                              key={lead.id}
                              onClick={() => setSelectedLead(lead)}
                              className="p-3.5 rounded-xl border border-pink-100 bg-[#FCFAFB] hover:border-pink-300 transition-colors cursor-pointer flex items-center justify-between"
                            >
                              <div>
                                <div className="text-xs font-extrabold text-slate-900">{lead.full_name}</div>
                                <div className="text-[11px] text-slate-500">{lead.company_name} · {lead.email}</div>
                              </div>
                              <span className="px-2.5 py-1 rounded-lg bg-brand-50 text-brand-800 text-[10px] font-bold">
                                Demo Confirmed
                              </span>
                            </div>
                          ))
                      )}
                    </div>
                  </div>

                  <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                    <span>Google Meet video links generated automatically</span>
                    <button
                      onClick={() => setActiveTab('meetings')}
                      className="font-bold text-brand-700 hover:underline"
                    >
                      Calendar View
                    </button>
                  </div>
                </div>

                {/* Recent Inbound Leads */}
                <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-brand-700" />
                        <h3 className="text-sm font-extrabold text-slate-900">Recent Inbound Submissions</h3>
                      </div>
                      <button
                        onClick={() => setActiveTab('leads')}
                        className="text-xs font-bold text-brand-700 hover:underline"
                      >
                        All Leads ({totalLeads}) →
                      </button>
                    </div>

                    <div className="space-y-3">
                      {leads.slice(0, 3).map(lead => (
                        <div
                          key={lead.id}
                          onClick={() => setSelectedLead(lead)}
                          className="p-3.5 rounded-xl border border-slate-200/80 bg-white hover:border-slate-300 transition-colors cursor-pointer flex items-center justify-between"
                        >
                          <div>
                            <div className="text-xs font-bold text-slate-900">{lead.full_name}</div>
                            <div className="text-[11px] text-slate-500">{lead.company_name || 'Independent'} · {lead.phone}</div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              lead.is_qualified ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {lead.status.replace('_', ' ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                    <span>Survey responses & UTM attribution stored</span>
                    <button
                      onClick={() => setActiveTab('leads')}
                      className="font-bold text-brand-700 hover:underline"
                    >
                      Manage Leads
                    </button>
                  </div>
                </div>

              </div>

            </div>
          )}

          {/* TAB 2: LEADS DIRECTORY & SURVEY RECORDS */}
          {activeTab === 'leads' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden animate-in fade-in duration-200">
              
              {/* Category Segmented Quick Filter Bar */}
              <div className="p-3 bg-slate-100/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLeadCategoryFilter('all')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      leadCategoryFilter === 'all'
                        ? 'bg-[#182c26] text-[#d2f56d] shadow-sm'
                        : 'bg-white hover:bg-slate-200 text-slate-700 border border-slate-200'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>All Active</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20">{totalLeads}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLeadCategoryFilter('form_only')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      leadCategoryFilter === 'form_only'
                        ? 'bg-amber-600 text-white shadow-sm ring-2 ring-amber-300'
                        : 'bg-white hover:bg-amber-50 text-amber-900 border border-amber-300'
                    }`}
                  >
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                    <span>Form Only (No Meeting)</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-100 text-amber-900 font-extrabold">{formOnlyCount}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLeadCategoryFilter('booked')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      leadCategoryFilter === 'booked'
                        ? 'bg-emerald-700 text-white shadow-sm ring-2 ring-emerald-300'
                        : 'bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Demos Booked</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-900 font-extrabold">{bookedMeetings}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setLeadCategoryFilter('trash')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    leadCategoryFilter === 'trash'
                      ? 'bg-rose-700 text-white shadow-sm ring-2 ring-rose-300'
                      : 'bg-white hover:bg-rose-50 text-slate-600 border border-slate-200'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                  <span>Deleted Section ({deletedCount})</span>
                </button>
              </div>

              {/* Filter and Search Bar */}
              <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search by name, email, phone, or company..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-700 bg-white"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value)}
                    className="text-xs font-semibold bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-700 focus:outline-none"
                  >
                    <option value="all">All Statuses ({totalLeads})</option>
                    <option value="new">New ({newLeads})</option>
                    <option value="qualified">Qualified ({qualifiedLeads})</option>
                    <option value="unqualified">Unqualified ({unqualifiedLeads})</option>
                    <option value="meeting_booked">Meeting Booked ({bookedMeetings})</option>
                    <option value="meeting_completed">Meeting Completed</option>
                    <option value="no_show">No Show</option>
                    <option value="follow_up">Follow Up</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
              </div>

              {/* Table */}
              <div className="overflow-x-auto w-full max-w-full border border-slate-200/80 rounded-xl">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                    <tr>
                      <th className="py-3.5 px-4">Prospect & Contact</th>
                      <th className="py-3.5 px-4">Booking Status</th>
                      <th className="py-3.5 px-4">Survey Fit</th>
                      <th className="py-3.5 px-4">Pipeline Status</th>
                      <th className="py-3.5 px-4">Ad Source</th>
                      <th className="py-3.5 px-4">Captured</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLeads.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400">
                          {leadCategoryFilter === 'trash'
                            ? 'No deleted leads in trash.'
                            : leadCategoryFilter === 'form_only'
                            ? 'No form-only leads without meetings found.'
                            : 'No leads matching your search criteria.'}
                        </td>
                      </tr>
                    ) : (
                      filteredLeads.map(lead => {
                        const booked = isLeadBooked(lead);
                        return (
                          <tr
                            key={lead.id}
                            onClick={() => setSelectedLead(lead)}
                            className={`transition-colors cursor-pointer ${
                              lead.is_deleted ? 'bg-rose-50/20 hover:bg-rose-50/50' : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-extrabold text-slate-900">{lead.full_name}</div>
                              <div className="text-[11px] text-slate-500">{lead.email} · {lead.phone}</div>
                              {lead.company_name && (
                                <div className="text-[10px] text-slate-400 font-medium">{lead.company_name}</div>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              {lead.is_deleted ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px] border border-rose-200">
                                  <Trash2 className="w-3 h-3 text-rose-600" />
                                  <span>In Deleted Section</span>
                                </span>
                              ) : booked ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 font-extrabold text-[10px] border border-emerald-200 shadow-2xs">
                                  <Calendar className="w-3 h-3 text-emerald-600" />
                                  <span>Demo Booked</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 font-extrabold text-[10px] border border-amber-300 shadow-2xs animate-pulse">
                                  <AlertCircle className="w-3 h-3 text-amber-600" />
                                  <span>Form Only (No Meeting)</span>
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              {lead.is_qualified ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold border border-emerald-200 text-[10px]">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Qualified</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold text-[10px]">
                                  <span>Unqualified</span>
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-bold text-[10px] uppercase tracking-wider border border-slate-200">
                                {lead.status.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-[10px] text-slate-500">
                              {lead.utm_params?.utm_source || 'direct'}
                            </td>
                            <td className="py-3.5 px-4 text-slate-500 text-[11px]">
                              {new Date(lead.created_at).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              {lead.is_deleted ? (
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    handleRestoreLead(lead.id);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1 shadow-xs cursor-pointer"
                                  title="Restore Lead back to active list"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Restore</span>
                                </button>
                              ) : (
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      setSelectedLead(lead);
                                    }}
                                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                                    title="Inspect Lead"
                                  >
                                    <span>Inspect</span>
                                    <ChevronRight className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      setLeadToDelete(lead);
                                    }}
                                    className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                                    title="Move to Deleted Section"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

            </div>
          )}

          {/* TAB 3: DEMO APPOINTMENTS & INTERACTIVE GOOGLE CALENDAR */}
          {activeTab === 'meetings' && (() => {
            // Calendar calculation helpers
            const year = calendarMonth.getFullYear();
            const month = calendarMonth.getMonth();
            const monthName = calendarMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' });

            const firstDayIndex = new Date(year, month, 1).getDay();
            const daysInMonth = new Date(year, month + 1, 0).getDate();
            const daysInPrevMonth = new Date(year, month, 0).getDate();

            type DayCell = {
              date: Date;
              dayNum: number;
              dateString: string;
              isCurrentMonth: boolean;
              isToday: boolean;
            };

            const cells: DayCell[] = [];
            const todayStr = new Date().toISOString().split('T')[0];

            // Trailing days of previous month
            for (let i = firstDayIndex - 1; i >= 0; i--) {
              const dNum = daysInPrevMonth - i;
              const d = new Date(year, month - 1, dNum);
              const dStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
              cells.push({
                date: d,
                dayNum: dNum,
                dateString: dStr,
                isCurrentMonth: false,
                isToday: dStr === todayStr,
              });
            }

            // Current month days
            for (let i = 1; i <= daysInMonth; i++) {
              const d = new Date(year, month, i);
              const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
              cells.push({
                date: d,
                dayNum: i,
                dateString: dStr,
                isCurrentMonth: true,
                isToday: dStr === todayStr,
              });
            }

            // Leading days of next month
            const remaining = (7 - (cells.length % 7)) % 7;
            for (let i = 1; i <= remaining; i++) {
              const d = new Date(year, month + 1, i);
              const dStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
              cells.push({
                date: d,
                dayNum: i,
                dateString: dStr,
                isCurrentMonth: false,
                isToday: dStr === todayStr,
              });
            }

            // Selected date appointments (Strictly active, non-deleted leads)
            const selectedDayBookings = activeBookings.filter(b => {
              const bDate = b.meeting_start ? b.meeting_start.split('T')[0] : '';
              return bDate === selectedDate;
            });

            const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

            return (
              <div className="space-y-6 animate-in fade-in duration-200">
                {/* Calendar Header with Controls */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-3 sm:gap-4 w-full max-w-full">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-brand-50 border border-brand-200 flex items-center justify-center text-brand-700 shrink-0">
                      <CalendarDays className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-base sm:text-lg font-black text-slate-900 font-display">{monthName}</h2>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold inline-flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Live GCal Sync
                        </span>
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                        Admin Timezone: <strong className="text-slate-700">{settings?.business_timezone || 'Asia/Kolkata'}</strong> · {activeBookings.length} Active Booked Sessions
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-full">
                    {/* Timezone Filter for Viewing Sessions (Default: India IST) */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                      <Globe className="w-3.5 h-3.5 text-brand-700 ml-1 shrink-0" />
                      <span className="text-[10px] sm:text-[11px] font-bold text-slate-500">Zone:</span>
                      <select
                        value={adminViewTimezone}
                        onChange={e => setAdminViewTimezone(e.target.value)}
                        className="text-[11px] sm:text-xs font-bold bg-white text-slate-800 border border-slate-200 rounded-lg px-1.5 sm:px-2 py-1 focus:ring-1 focus:ring-brand-700 cursor-pointer shadow-2xs"
                      >
                        <option value="Asia/Kolkata">🇮🇳 India (IST)</option>
                        <option value="America/New_York">🇺🇸 Eastern (ET)</option>
                        <option value="America/Chicago">🇺🇸 Central (CT)</option>
                        <option value="America/Denver">🇺🇸 Mountain (MT)</option>
                        <option value="America/Los_Angeles">🇺🇸 Pacific (PT)</option>
                        <option value="Europe/London">🇬🇧 London (GMT)</option>
                        <option value="UTC">🌐 UTC</option>
                      </select>
                    </div>

                    {/* Month Nav Buttons with Separate Today & Visible Month Name */}
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <button
                        onClick={() => {
                          const now = new Date();
                          setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                          setSelectedDate(now.toISOString().split('T')[0]);
                        }}
                        className="px-2.5 sm:px-3 py-1.5 text-xs font-extrabold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors shadow-2xs cursor-pointer"
                      >
                        Today
                      </button>

                      <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-inner">
                        <button
                          onClick={() => setCalendarMonth(new Date(year, month - 1, 1))}
                          className="p-1 sm:p-1.5 rounded-lg hover:bg-white text-slate-700 transition-colors cursor-pointer"
                          title="Previous Month"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <span className="px-1.5 sm:px-3 text-xs sm:text-sm font-black text-slate-900 font-display min-w-[105px] sm:min-w-[140px] text-center select-none truncate">
                          {monthName}
                        </span>
                        <button
                          onClick={() => setCalendarMonth(new Date(year, month + 1, 1))}
                          className="p-1 sm:p-1.5 rounded-lg hover:bg-white text-slate-700 transition-colors cursor-pointer"
                          title="Next Month"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* View Switcher: Grid vs Agenda */}
                    <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
                      <button
                        onClick={() => setCalendarViewMode('grid')}
                        className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          calendarViewMode === 'grid'
                            ? 'bg-white text-brand-800 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <CalendarDays className="w-3.5 h-3.5" />
                        <span>Grid</span>
                      </button>
                      <button
                        onClick={() => setCalendarViewMode('agenda')}
                        className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          calendarViewMode === 'agenda'
                            ? 'bg-white text-brand-800 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <List className="w-3.5 h-3.5" />
                        <span>Agenda</span>
                      </button>
                    </div>

                    <button
                      onClick={loadAllData}
                      className="p-1.5 sm:p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
                      title="Refresh FreeBusy data"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {calendarViewMode === 'grid' ? (
                  /* ================= MONTH GRID VIEW + SIDE AGENDA ================= */
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start max-w-full">
                    
                    {/* Left: 7-Column Interactive Month Grid with horizontal containment */}
                    <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden max-w-full">
                      <div className="overflow-x-auto w-full max-w-full">
                        <div className="min-w-[560px] sm:min-w-full">
                          {/* Day Names Bar */}
                          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/80 text-center py-2.5 text-[11px] font-extrabold text-slate-600 uppercase tracking-wider">
                            {dayNames.map(d => (
                              <div key={d} className={d === 'Sun' || d === 'Sat' ? 'text-slate-400' : ''}>
                                {d}
                              </div>
                            ))}
                          </div>

                          {/* Days Grid */}
                          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
                            {cells.map((cell, idx) => {
                              const cellBookings = activeBookings.filter(b => {
                                const bDate = b.meeting_start ? b.meeting_start.split('T')[0] : '';
                                return bDate === cell.dateString;
                              });
                              const isSelected = selectedDate === cell.dateString;

                              return (
                                <div
                                  key={idx}
                                  onClick={() => {
                                    setSelectedDate(cell.dateString);
                                    if (cellBookings.length > 0) {
                                      setSelectedBooking(cellBookings[0]);
                                    }
                                  }}
                                  className={`min-h-[96px] p-2 flex flex-col justify-between transition-all cursor-pointer ${
                                    !cell.isCurrentMonth
                                      ? 'bg-slate-50/40 text-slate-300'
                                      : isSelected
                                      ? 'bg-blue-50/60 ring-2 ring-inset ring-blue-600'
                                      : 'hover:bg-slate-50/70 text-slate-800 bg-white'
                                  }`}
                                >
                                  <div className="flex items-center justify-between">
                                    <span
                                      className={`text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center ${
                                        cell.isToday
                                          ? 'bg-[#274c3b] text-[#d2f56d] border-l-2 border-[#d2f56d] font-extrabold shadow-xs'
                                          : isSelected
                                          ? 'text-blue-900 font-black'
                                          : cell.isCurrentMonth
                                          ? 'text-slate-800'
                                          : 'text-slate-300'
                                      }`}
                                    >
                                      {cell.dayNum}
                                    </span>

                                    {cellBookings.length > 0 && (
                                      <span className="w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-emerald-200" />
                                    )}
                                  </div>

                                  {/* Meeting Chips on Date */}
                                  <div className="space-y-1 mt-1">
                                    {cellBookings.slice(0, 2).map(b => {
                                      const leadObj = b.lead || leads.find(l => l.id === b.lead_id);
                                      const timeFormatted = new Date(b.meeting_start).toLocaleTimeString('en-US', {
                                        hour: 'numeric',
                                        minute: '2-digit',
                                        hour12: true,
                                        timeZone: adminViewTimezone,
                                      });

                                      return (
                                        <div
                                          key={b.id}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedDate(cell.dateString);
                                            setSelectedBooking(b);
                                          }}
                                          className="px-1.5 py-0.5 rounded text-[10px] font-bold truncate transition-colors flex items-center gap-1 bg-slate-900 text-white hover:bg-[#274c3b] shadow-2xs"
                                          title={`${timeFormatted} - ${leadObj?.company_name || leadObj?.full_name || 'Prospect'}`}
                                        >
                                          <Clock className="w-2.5 h-2.5 shrink-0 opacity-80" />
                                          <span className="truncate">{timeFormatted}</span>
                                        </div>
                                      );
                                    })}

                                    {cellBookings.length > 2 && (
                                      <div className="text-[9px] font-bold text-slate-500 text-right pr-1">
                                        +{cellBookings.length - 2} more
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Right: Selected Date Agenda Detail Panel */}
                    <div className="lg:col-span-4 space-y-4">
                      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                          <div>
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                              Selected Date
                            </div>
                            <h3 className="text-sm font-black text-slate-900">
                              {new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-US', {
                                weekday: 'short',
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                            </h3>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
                            {selectedDayBookings.length} {selectedDayBookings.length === 1 ? 'Meeting' : 'Meetings'}
                          </span>
                        </div>

                        {/* Meetings on Selected Day (Clean scrollable list to match grid height) */}
                        <div className="mt-4 space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                          {selectedDayBookings.length === 0 ? (
                            <div className="py-8 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-xl">
                              No demo appointments scheduled for this date.
                            </div>
                          ) : (
                            selectedDayBookings.map(b => {
                              const leadObj = b.lead || leads.find(l => l.id === b.lead_id);
                              const isCur = selectedBooking?.id === b.id;

                              const startTime = new Date(b.meeting_start).toLocaleTimeString('en-US', {
                                hour: 'numeric',
                                minute: '2-digit',
                                hour12: true,
                                timeZone: adminViewTimezone,
                              });
                              const endTime = new Date(b.meeting_end).toLocaleTimeString('en-US', {
                                hour: 'numeric',
                                minute: '2-digit',
                                hour12: true,
                                timeZone: adminViewTimezone,
                              });

                              return (
                                <div
                                  key={b.id}
                                  onClick={() => setSelectedBooking(b)}
                                  className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                                    isCur
                                      ? 'border-[#274c3b] bg-[#edf3e3]/60 shadow-xs'
                                      : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="flex items-center justify-between mb-1.5">
                                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                                      <Clock className="w-3.5 h-3.5 text-[#274c3b]" />
                                      <span>{startTime} – {endTime}</span>
                                    </div>
                                    <span
                                      className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                                        b.status === 'confirmed'
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : b.status === 'completed'
                                          ? 'bg-slate-200 text-slate-700'
                                          : 'bg-rose-100 text-rose-800'
                                      }`}
                                    >
                                      {b.status}
                                    </span>
                                  </div>

                                  <div className="text-xs font-bold text-slate-900">
                                    {leadObj?.full_name || 'Prospect'}
                                  </div>
                                  <div className="text-[11px] text-slate-500 mb-2">
                                    {leadObj?.company_name || 'IT Support Business'}
                                  </div>

                                  <div className="flex items-center gap-2 pt-2 border-t border-slate-200/60">
                                    {b.meeting_link && (
                                      <a
                                        href={b.meeting_link}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex-1 py-1.5 px-2 bg-[#182c26] hover:bg-[#274c3b] border border-[#d2f56d]/30 text-[#d2f56d] text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-colors"
                                      >
                                        <Video className="w-3 h-3" />
                                        <span>Google Meet</span>
                                      </a>
                                    )}

                                    {leadObj && (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedLead(leadObj);
                                        }}
                                        className="py-1.5 px-2.5 border border-slate-200 hover:bg-white rounded-lg text-[11px] font-bold text-slate-700 transition-colors cursor-pointer"
                                      >
                                        Lead Record
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>

                      {/* Active Booking Detailed Card */}
                      {selectedBooking && (
                        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
                          <div className="text-xs font-extrabold text-slate-900 pb-2 border-b border-slate-100 flex items-center justify-between">
                            <span>Meeting Control & Actions</span>
                            <span className="text-[10px] text-slate-400 font-mono">ID: {selectedBooking.id.slice(0, 10)}</span>
                          </div>

                          <div className="text-xs space-y-1.5 text-slate-600">
                            <div>
                              <strong>Title:</strong> {selectedBooking.meeting_title}
                            </div>
                            <div>
                              <strong>Prospect Zone:</strong> {selectedBooking.prospect_timezone}
                            </div>
                            <div>
                              <strong>Admin Zone:</strong> {selectedBooking.admin_timezone}
                            </div>
                          </div>

                          <div className="pt-2 flex flex-col gap-2">
                            <div className="text-[10px] uppercase font-bold text-slate-400">Update Booking State</div>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                onClick={() => handleUpdateBookingStatus(selectedBooking.id, 'completed')}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold border border-emerald-200 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Completed</span>
                              </button>
                              <button
                                onClick={() => handleUpdateBookingStatus(selectedBooking.id, 'no_show')}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-bold border border-rose-200 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>No-Show</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  handleUpdateBookingStatus(selectedBooking.id, 'cancelled');
                                  setSelectedBooking(null);
                                }}
                                className="col-span-2 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-bold border border-rose-200 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Cancel & Remove from Calendar</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                  </div>
                ) : (
                  /* ================= AGENDA CHRONOLOGICAL LIST VIEW ================= */
                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4">
                    <div className="text-sm font-extrabold text-slate-900 pb-3 border-b border-slate-100">
                      Chronological Agenda ({activeBookings.length} Active Appointments)
                    </div>

                    {activeBookings.length === 0 ? (
                      <div className="py-12 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-2xl">
                        No active meetings scheduled.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {activeBookings.map(b => {
                          const leadObj = b.lead || leads.find(l => l.id === b.lead_id);
                          const dateObj = new Date(b.meeting_start);
                          const dateFormatted = dateObj.toLocaleDateString('en-US', {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                            timeZone: adminViewTimezone,
                          });
                          const timeFormatted = dateObj.toLocaleTimeString('en-US', {
                            hour: 'numeric',
                            minute: '2-digit',
                            hour12: true,
                            timeZone: adminViewTimezone,
                          });

                          return (
                            <div
                              key={b.id}
                              className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:border-pink-300 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-black text-brand-900 bg-brand-50 px-2 py-0.5 rounded border border-brand-200">
                                    {dateFormatted} · {timeFormatted}
                                  </span>
                                  <span className="text-sm font-extrabold text-slate-900">
                                    {leadObj?.full_name || 'Prospect'}
                                  </span>
                                  <span className="text-xs text-slate-500">
                                    ({leadObj?.company_name || 'MSP'})
                                  </span>
                                </div>
                                <div className="text-xs text-slate-500 flex items-center gap-3">
                                  <span>Email: <strong className="text-slate-700">{leadObj?.email || 'N/A'}</strong></span>
                                  <span>Phone: <strong className="text-slate-700">{leadObj?.phone || 'N/A'}</strong></span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                {b.meeting_link && (
                                  <a
                                    href={b.meeting_link}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-3 py-1.5 rounded-lg bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                                  >
                                    <Video className="w-3.5 h-3.5" />
                                    <span>Google Meet</span>
                                  </a>
                                )}
                                {leadObj && (
                                  <button
                                    onClick={() => setSelectedLead(leadObj)}
                                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors"
                                  >
                                    Lead Profile
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

              </div>
            );
          })()}

          {/* TAB 4: SURVEY ENGINE & QUESTION CONFIG (3 VS 5 QUESTIONS) */}
          {activeTab === 'survey_config' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-6 animate-in fade-in duration-200">
              
              {/* Header & 3 vs 5 Toggle */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 font-display">
                    Qualification Survey Questions & Rule Architecture
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure question count and qualification criteria. Discrepancy between earlier 3-question prompt and 5-question development task is fully handled here.
                  </p>
                </div>

                {/* Live 3 vs 5 Toggle Switch */}
                <div className="flex items-center gap-2 p-1.5 bg-slate-100 rounded-2xl border border-slate-200">
                  <button
                    onClick={() => handleSaveSettings({ survey_mode: '5_questions' })}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      settings?.survey_mode === '5_questions'
                        ? 'bg-brand-700 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    5 Questions (Official Default)
                  </button>

                  <button
                    onClick={() => handleSaveSettings({ survey_mode: '3_questions' })}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      settings?.survey_mode === '3_questions'
                        ? 'bg-brand-700 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    3 Questions (Accelerated Mode)
                  </button>
                </div>
              </div>

              {/* Status Banner */}
              <div className="p-4 rounded-xl bg-pink-50/60 border border-pink-200/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-brand-700 text-white flex items-center justify-center font-bold text-xs">
                    {settings?.survey_mode === '3_questions' ? '3' : '5'}
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-900 block">
                      Currently Active: {settings?.survey_mode === '3_questions' ? '3-Question Accelerated Survey' : '5-Question Complete Task Survey'}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Changes apply instantly to live landing page qualification modal without server restart.
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                  Live Synced
                </span>
              </div>

              {/* Question Breakdown List */}
              <div className="space-y-4 pt-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  All 5 Specified Questions & Scoring Weights:
                </h4>

                {allSurveyQuestions.map(q => {
                  const isActive = settings?.survey_mode === '5_questions' || q.in3Mode;
                  return (
                    <div
                      key={q.num}
                      className={`p-4 rounded-2xl border transition-all ${
                        isActive
                          ? 'bg-white border-slate-200/90 shadow-2xs'
                          : 'bg-slate-50 border-slate-200/60 opacity-60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <span
                            className={`w-6 h-6 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                              isActive ? 'bg-brand-700 text-white' : 'bg-slate-200 text-slate-500'
                            }`}
                          >
                            Q{q.num}
                          </span>
                          <div>
                            <h5 className="text-xs sm:text-sm font-extrabold text-slate-900">
                              {q.question}
                            </h5>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {q.description}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                            isActive
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {isActive ? 'Active in Funnel' : 'Disabled in 3-Q Mode'}
                        </span>
                      </div>

                      {/* Options Preview */}
                      <div className="mt-3 pl-9 flex flex-wrap gap-1.5">
                        {q.options.map((opt, i) => (
                          <span
                            key={i}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200/60 text-[10px] font-medium text-slate-700"
                          >
                            {opt}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

            </div>
          )}

          {/* TAB 5: CALENDAR AVAILABILITY & GENERAL SETTINGS */}
          {activeTab === 'settings' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-6 max-w-3xl animate-in fade-in duration-200">
              <div className="pb-4 border-b border-slate-100">
                <h3 className="text-base font-extrabold text-slate-900 font-display">
                  Google Calendar & Funnel Operating Rules
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Adjust working hours, buffer times, minimum advance notice, and US business timezone.
                </p>
              </div>

              <div className="space-y-4">
                
                {/* 1-Click Google Calendar OAuth Connection Box */}
                <div className="p-5 rounded-2xl bg-gradient-to-br from-[#182c26] to-[#11201b] text-white border border-[#d2f56d]/30 shadow-lg mb-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-[#274c3b] flex items-center justify-center text-[#d2f56d] border border-[#d2f56d]/30 shrink-0">
                          <Calendar className="w-5 h-5 stroke-[2.2]" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-black text-white font-display">
                              Google Calendar 1-Click Sync
                            </h4>
                            <span className="w-2 h-2 rounded-full bg-[#d2f56d] live-indicator" />
                          </div>
                          <span className="text-[11px] text-[#dce3d4] block">
                            {settings?.google_calendar_connected
                              ? `Active Calendar: ${settings?.google_calendar_id || 'primary'}`
                              : 'Connect your personal Google Calendar for real-time demo booking & Google Meet generation'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href="/api/auth/google"
                        className="px-5 py-2.5 rounded-xl bg-[#d2f56d] hover:bg-[#bfe259] text-[#182c26] font-black text-xs inline-flex items-center gap-2 shadow-md hover:scale-105 active:scale-95 transition-all cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>{settings?.google_calendar_connected ? 'Reconnect Calendar' : 'Connect Google Calendar'}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  {/* Client ID / Secret configuration fields */}
                  <div className="mt-4 pt-4 border-t border-[#274c3b] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#dce3d4] mb-1">
                        Google Client ID (Google Cloud Console)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 123456789-xyz.apps.googleusercontent.com"
                        value={(settingsDraft as any).google_client_id || ''}
                        onChange={e => setSettingsDraft(prev => ({ ...prev, google_client_id: e.target.value } as any))}
                        className="w-full text-xs font-mono bg-[#0b1512] border border-[#274c3b] rounded-xl p-2.5 text-white focus:border-[#d2f56d] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#dce3d4] mb-1">
                        Google Client Secret
                      </label>
                      <input
                        type="password"
                        placeholder={(settings as any)?.has_google_client_secret ? 'Secret configured (leave blank to keep)' : 'GOCSPX-...'}
                        value={(settingsDraft as any).google_client_secret || ''}
                        onChange={e => setSettingsDraft(prev => ({ ...prev, google_client_secret: e.target.value } as any))}
                        className="w-full text-xs font-mono bg-[#0b1512] border border-[#274c3b] rounded-xl p-2.5 text-white focus:border-[#d2f56d] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Permanent Google Meet Link Input */}
                  <div className="mt-3 pt-3 border-t border-[#274c3b]">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#d2f56d] mb-1 flex items-center gap-1.5">
                      <Video className="w-3.5 h-3.5" />
                      Permanent Google Meet Link (Shared With All Prospects)
                    </label>
                    <input
                      type="url"
                      placeholder="https://meet.google.com/xyz-abcd-efg"
                      value={settingsDraft.google_meet_link || ''}
                      onChange={e => setSettingsDraft(prev => ({ ...prev, google_meet_link: e.target.value }))}
                      className="w-full text-xs font-mono bg-[#0b1512] border border-[#274c3b] rounded-xl p-2.5 text-white focus:border-[#d2f56d] focus:outline-none"
                    />
                    <span className="text-[10px] text-[#dce3d4] mt-1 block">
                      Enter your fixed Google Meet room URL. Every prospect who books a demo will automatically receive this exact link in their confirmation &amp; calendar invite.
                    </span>
                  </div>

                  {/* Live Vercel & Dev Redirect URI Box */}
                  <div className="mt-3 p-3.5 rounded-xl bg-[#0b1512] border border-[#274c3b] space-y-2.5 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase text-[#d2f56d] block tracking-wider">
                          Live Production Callback URI:
                        </span>
                        <span className="font-mono text-xs text-white font-bold select-all truncate block mt-0.5">
                          https://jewarinternational.vercel.app/api/auth/google/callback
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined') {
                            navigator.clipboard.writeText('https://jewarinternational.vercel.app/api/auth/google/callback');
                            showToast('Live Callback URI copied to clipboard!');
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-[#d2f56d] hover:bg-[#bfe854] text-[#182c26] text-xs font-black uppercase shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Live URI</span>
                      </button>
                    </div>

                    <div className="pt-2 border-t border-[#274c3b]/60 flex items-center justify-between text-[11px] text-slate-400">
                      <span className="truncate">Local Dev: <code className="text-[#edf3e3]">{`${currentOrigin}/api/auth/google/callback`}</code></span>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined') {
                            navigator.clipboard.writeText(`${currentOrigin}/api/auth/google/callback`);
                            showToast('Local Dev URI copied!');
                          }
                        }}
                        className="text-[10px] text-[#d2f56d] hover:underline font-bold shrink-0 ml-2 cursor-pointer"
                      >
                        Copy Local
                      </button>
                    </div>
                  </div>

                  {/* Simple 3-Step Google Setup Guide */}
                  <div className="mt-4 pt-4 border-t border-[#274c3b]/80 space-y-2 text-xs text-[#dce3d4]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-black uppercase tracking-wider text-[#d2f56d] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        Quick Setup (3 Easy Steps):
                      </span>
                      <a
                        href="https://console.cloud.google.com/apis/credentials"
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-bold text-[#d2f56d] hover:underline"
                      >
                        Google Console ↗
                      </a>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full bg-[#274c3b] text-[#d2f56d] font-black flex items-center justify-center shrink-0 text-[10px]">1</span>
                      <span>
                        <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer" className="text-white underline font-bold">Calendar API</a> aur <a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com" target="_blank" rel="noreferrer" className="text-white underline font-bold">Gmail API</a> Enable karo.
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full bg-[#274c3b] text-[#d2f56d] font-black flex items-center justify-center shrink-0 text-[10px]">2</span>
                      <span>
                        Client ID &amp; Secret upar daal kar <strong>Save Settings</strong> dabao.
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full bg-[#274c3b] text-[#d2f56d] font-black flex items-center justify-center shrink-0 text-[10px]">3</span>
                      <span>
                        Upar green <strong>Reconnect / Connect Calendar</strong> button par click karke Google login mein <strong>Allow</strong> kar do!
                      </span>
                    </div>
                  </div>
                </div>

                {/* Automated Email Reminders Status Card (Instant · 24h · 5h · 1h · 5m) */}
                <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[#182c26] text-[#d2f56d] flex items-center justify-center shrink-0 shadow-xs">
                        <Mail className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                          Automated Gmail Reminders (US Prospect Timezone)
                        </h4>
                        <p className="text-[11px] text-slate-600">
                          Instant + 24h, 5h, 1h &amp; 5-Min reminders (prospect ke US time par).
                        </p>
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-2xs">
                      <input
                        type="checkbox"
                        checked={settingsDraft.email_automations_enabled !== false}
                        onChange={e => setSettingsDraft(prev => ({ ...prev, email_automations_enabled: e.target.checked }))}
                        className="accent-[#274c3b] w-3.5 h-3.5"
                      />
                      <span className="text-[11px] font-bold text-slate-800">
                        {settingsDraft.email_automations_enabled !== false ? 'Enabled' : 'Paused'}
                      </span>
                    </label>
                  </div>

                  {/* Live Status Pills */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                    <div className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                      <span className="font-bold text-slate-700">1. Gmail Send Permission:</span>
                      {(settings as any)?.gmail_send_enabled ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[10px]">
                          ✓ Active
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-extrabold text-[10px]">
                          Pending — Allow Neeche ↓
                        </span>
                      )}
                    </div>

                    <div className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                      <span className="font-bold text-slate-700">2. QStash Timer (24h/5h/1h/5m):</span>
                      {(settings as any)?.has_qstash_configured ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[10px]">
                          ✓ Live Active
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-extrabold text-[10px]">
                          Pending Vercel Keys
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Ultra-Simple Action Guide */}
                  <div className="p-3.5 rounded-xl bg-white border border-emerald-200/80 space-y-2.5 text-xs text-slate-700">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <span className="text-[11px] font-black uppercase tracking-wider text-[#182c26] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#274c3b]" />
                        {(settings as any)?.gmail_send_enabled
                          ? 'Gmail Automation Active & Ready!'
                          : 'Gmail Chalu Karne Ke 2 Aasaan Steps:'}
                      </span>

                      <button
                        type="button"
                        onClick={handleSendTestEmail}
                        disabled={sendingTestEmail}
                        className="px-3 py-1 rounded-lg bg-[#edf3e3] hover:bg-[#dce8cc] text-[#182c26] border border-[#dce3d4] font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {sendingTestEmail ? <Loader2 className="w-3 h-3 animate-spin" /> : <Mail className="w-3 h-3" />}
                        <span>{sendingTestEmail ? 'Sending...' : 'Send Test Email'}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#182c26] text-[#d2f56d] font-black flex items-center justify-center shrink-0 text-[11px]">1</span>
                        <span>Google Console mein <strong>Gmail API</strong> Enable karein:</span>
                      </div>
                      <a
                        href="https://console.cloud.google.com/apis/library/gmail.googleapis.com"
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1 rounded-lg bg-white hover:bg-slate-100 text-[#182c26] border border-slate-300 font-bold text-[11px] inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Enable Gmail API ↗</span>
                      </a>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#182c26] text-[#d2f56d] font-black flex items-center justify-center shrink-0 text-[11px]">2</span>
                        <span>Google popup mein <strong>Send email</strong> tick karke Allow karein:</span>
                      </div>
                      <a
                        href="/api/auth/google"
                        className="px-3 py-1 rounded-lg bg-[#182c26] hover:bg-[#274c3b] text-[#d2f56d] font-bold text-[11px] inline-flex items-center gap-1.5 shadow-2xs shrink-0"
                      >
                        <Mail className="w-3 h-3" />
                        <span>{(settings as any)?.gmail_send_enabled ? 'Reconnect Gmail' : 'Allow Gmail Send Now'}</span>
                      </a>
                    </div>

                    <div className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-0.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>
                        Emails <strong>{settings?.google_calendar_id || 'tushar@jewarinternational.com'}</strong> se Primary Inbox format mein jaati hain (Test Email dabakar check karein).
                      </span>
                    </div>
                  </div>
                </div>
                
                {/* Business Timezone with Real Country Flag */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Admin Business Timezone (Default: India IST)
                    </label>
                    <span className="text-[10px] text-brand-700 font-extrabold flex items-center gap-1.5 bg-[#edf3e3] px-2 py-0.5 rounded-full border border-[#dce3d4]">
                      {getTimezoneFlag(settingsDraft.business_timezone || 'Asia/Kolkata', 'w-3.5 h-2.5 rounded-xs')}
                      <span>{settingsDraft.business_timezone === 'Asia/Kolkata' ? 'India IST Active' : 'Active Timezone'}</span>
                    </span>
                  </div>

                  <div className="relative flex items-center">
                    <div className="absolute left-3 z-10 pointer-events-none flex items-center">
                      {getTimezoneFlag(settingsDraft.business_timezone || 'Asia/Kolkata', 'w-5 h-3.5 rounded-xs shadow-xs')}
                    </div>
                    <select
                      value={settingsDraft.business_timezone || 'Asia/Kolkata'}
                      onChange={e => setSettingsDraft(prev => ({ ...prev, business_timezone: e.target.value }))}
                      className="w-full text-xs font-bold border border-slate-200 rounded-xl pl-11 pr-4 py-2.5 text-slate-800 focus:ring-2 focus:ring-brand-700 bg-white cursor-pointer shadow-2xs"
                    >
                      <option value="Asia/Kolkata">India Standard Time (Asia/Kolkata · IST)</option>
                      <option value="America/New_York">US Eastern Time (America/New_York · ET)</option>
                      <option value="America/Chicago">US Central Time (America/Chicago · CT)</option>
                      <option value="America/Denver">US Mountain Time (America/Denver · MT)</option>
                      <option value="America/Los_Angeles">US Pacific Time (America/Los_Angeles · PT)</option>
                      <option value="Europe/London">United Kingdom (Europe/London · GMT/BST)</option>
                      <option value="UTC">Coordinated Universal Time (UTC)</option>
                    </select>
                  </div>
                </div>

                {/* Working Hours with Professional 12-Hour AM/PM Pickers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <TimePickerAmPm
                    label="Working Hours Start"
                    value={settingsDraft.working_hours_start || '09:00'}
                    onChange={val => setSettingsDraft(prev => ({ ...prev, working_hours_start: val }))}
                  />
                  <TimePickerAmPm
                    label="Working Hours End"
                    value={settingsDraft.working_hours_end || '18:00'}
                    onChange={val => setSettingsDraft(prev => ({ ...prev, working_hours_end: val }))}
                  />
                </div>

                {/* Meeting Durations & Buffers */}
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Slot Duration (Min)
                    </label>
                    <input
                      type="number"
                      value={settingsDraft.meeting_duration_minutes || 30}
                      onChange={e => setSettingsDraft(prev => ({ ...prev, meeting_duration_minutes: Number(e.target.value) }))}
                      className="w-full text-xs font-bold border border-slate-200 rounded-xl p-2.5 text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Buffer Time (Min)
                    </label>
                    <input
                      type="number"
                      value={settingsDraft.buffer_before_minutes || 15}
                      onChange={e => setSettingsDraft(prev => ({ ...prev, buffer_before_minutes: Number(e.target.value) }))}
                      className="w-full text-xs font-bold border border-slate-200 rounded-xl p-2.5 text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Min Advance Notice (Hrs)
                    </label>
                    <input
                      type="number"
                      value={settingsDraft.min_notice_hours || 4}
                      onChange={e => setSettingsDraft(prev => ({ ...prev, min_notice_hours: Number(e.target.value) }))}
                      className="w-full text-xs font-bold border border-slate-200 rounded-xl p-2.5 text-slate-800"
                    />
                  </div>
                </div>

                {/* Meta Pixel Tracking ID */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-800">
                      Meta Pixel Tracking ID (Facebook Ads)
                    </label>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      Auto-Syncs with Landing Page
                    </span>
                  </div>
                  <input
                    type="text"
                    placeholder="e.g. 1234567890123456"
                    value={settingsDraft.meta_pixel_id || ''}
                    onChange={e => setSettingsDraft(prev => ({ ...prev, meta_pixel_id: e.target.value }))}
                    className="w-full text-xs font-mono border border-slate-200 rounded-xl p-2.5 text-slate-900 bg-white focus:ring-2 focus:ring-[#274c3b]"
                  />
                  <p className="text-[11px] text-slate-500">
                    Saved directly to Firebase. The landing page automatically loads this pixel for PageView, Lead, and Schedule conversion tracking.
                  </p>
                </div>

                {/* Save Button */}
                <div className="pt-4 border-t border-slate-100">
                  <button
                    onClick={() => handleSaveSettings()}
                    disabled={settingsSaving}
                    className="cta-glow-btn px-6 py-2.5 rounded-xl text-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-md hover:shadow-lg transition-all"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{settingsSaving ? 'Saving Configuration...' : 'Save Settings'}</span>
                  </button>
                </div>

              </div>

            </div>
          )}

        </div>
      </div>

      {/* ======================================================== */}
      {/* SLIDE-OVER LEAD PROFILE INSPECTOR DRAWER                 */}
      {/* ======================================================== */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-xl bg-white h-full min-h-screen p-6 sm:p-8 flex flex-col justify-between shadow-2xl overflow-y-auto border-l border-slate-200 animate-in slide-in-from-right duration-200">
            
            <div>
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase font-mono">
                    LEAD ID: {selectedLead.id}
                  </span>
                  <h3 className="text-xl font-black text-slate-900 font-display mt-0.5">
                    {selectedLead.full_name}
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    {selectedLead.is_deleted ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 font-extrabold text-[10px] border border-rose-200">
                        🗑️ In Deleted Section
                      </span>
                    ) : isLeadBooked(selectedLead) ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[10px] border border-emerald-200">
                        <Calendar className="w-3 h-3 text-emerald-700" /> Demo Booked
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-extrabold text-[10px] border border-amber-300">
                        <AlertCircle className="w-3 h-3 text-amber-700" /> Form Only (No Meeting Booked)
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedLead(null)}
                  className="p-2 rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Contact Information */}
              <div className="py-4 space-y-2 border-b border-slate-100 text-xs">
                <div className="flex items-center gap-2 text-slate-700">
                  <Mail className="w-4 h-4 text-brand-700 shrink-0" />
                  <a href={`mailto:${selectedLead.email}`} className="font-semibold text-brand-800 hover:underline">
                    {selectedLead.email}
                  </a>
                </div>
                <div className="flex items-center gap-2 text-slate-700">
                  <Phone className="w-4 h-4 text-brand-700 shrink-0" />
                  <a href={`tel:${selectedLead.phone}`} className="font-semibold text-slate-800 hover:underline">
                    {selectedLead.phone}
                  </a>
                </div>
                <div className="flex items-center gap-2 text-slate-700">
                  <Building className="w-4 h-4 text-brand-700 shrink-0" />
                  <span className="font-semibold text-slate-800">{selectedLead.company_name || 'Independent IT Company'}</span>
                </div>
              </div>

              {/* Survey Answers Detailed Breakdown */}
              <div className="py-4 border-b border-slate-100">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Qualification Survey Answers:
                  </h4>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      selectedLead.is_qualified ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {selectedLead.is_qualified ? 'Qualified' : 'Unqualified'}
                  </span>
                </div>

                <div className="space-y-2 bg-slate-50 p-4 rounded-xl text-xs border border-slate-200/70">
                  <div>
                    <span className="text-slate-400 font-semibold block text-[10px] uppercase">Q1. Business Type:</span>
                    <span className="font-bold text-slate-800">{selectedLead.survey_answers?.business_type || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold block text-[10px] uppercase">Q2. Role:</span>
                    <span className="font-bold text-slate-800">{selectedLead.survey_answers?.role || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold block text-[10px] uppercase">Q3. Serving Paying Clients:</span>
                    <span className="font-bold text-slate-800">{selectedLead.survey_answers?.serving_paying_clients || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold block text-[10px] uppercase">Q4. Budget ($400 + $200/mo):</span>
                    <span className="font-bold text-slate-800">{selectedLead.survey_answers?.budget_fit || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold block text-[10px] uppercase">Q5. Implementation Timeline:</span>
                    <span className="font-bold text-slate-800">{selectedLead.survey_answers?.timeline || 'N/A'}</span>
                  </div>
                </div>

                {selectedLead.qualification_notes && (
                  <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 leading-relaxed">
                    <strong>Qualification Audit:</strong> {selectedLead.qualification_notes}
                  </div>
                )}
              </div>

              {/* Attribution / UTM Campaign Details */}
              <div className="py-4 border-b border-slate-100">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  Campaign & Ad Attribution:
                </h4>
                <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 p-3 rounded-xl font-mono border border-slate-200/70">
                  <div>
                    <span className="text-slate-400 block">UTM Source:</span>
                    <span className="font-bold text-slate-800">{selectedLead.utm_params?.utm_source || 'direct'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Campaign:</span>
                    <span className="font-bold text-slate-800">{selectedLead.utm_params?.utm_campaign || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Ad Creative:</span>
                    <span className="font-bold text-slate-800">{selectedLead.utm_params?.utm_content || selectedLead.utm_params?.ad_id || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Medium:</span>
                    <span className="font-bold text-slate-800">{selectedLead.utm_params?.utm_medium || 'N/A'}</span>
                  </div>
                </div>
              </div>

              {/* Status Updater & Internal Team Notes */}
              <div className="py-4">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Update Lead Status:
                </label>
                <select
                  value={statusDraft}
                  onChange={e => setStatusDraft(e.target.value as LeadStatus)}
                  className="w-full text-xs font-bold border border-slate-200 rounded-xl p-2.5 text-slate-800 focus:ring-2 focus:ring-brand-700 mb-4 bg-white"
                >
                  <option value="new">New</option>
                  <option value="qualified">Qualified</option>
                  <option value="unqualified">Unqualified</option>
                  <option value="meeting_booked">Meeting Booked</option>
                  <option value="meeting_completed">Meeting Completed</option>
                  <option value="no_show">No Show</option>
                  <option value="follow_up">Follow Up</option>
                  <option value="closed">Closed</option>
                </select>

                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Internal Team Notes:
                </label>
                <textarea
                  rows={4}
                  value={notesDraft}
                  onChange={e => setNotesDraft(e.target.value)}
                  placeholder="Record call outcomes, custom scope requirements, or follow-up notes..."
                  className="w-full text-xs border border-slate-200 rounded-xl p-3 text-slate-800 focus:ring-2 focus:ring-brand-700 bg-white"
                />
              </div>

            </div>

            {/* Bottom Actions */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
              {selectedLead.is_deleted ? (
                <button
                  type="button"
                  onClick={() => handleRestoreLead(selectedLead.id)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore Lead</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setLeadToDelete(selectedLead)}
                  className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Move to Deleted Section</span>
                </button>
              )}

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSelectedLead(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Close
                </button>
                <button
                  onClick={handleSaveLeadProfile}
                  disabled={savingNotes}
                  className="cta-glow-btn px-6 py-2.5 rounded-full text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingNotes ? 'Saving...' : 'Save Lead Changes'}</span>
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* CONFIRMATION DIALOG: SOFT DELETE LEAD                     */}
      {/* ======================================================== */}
      {leadToDelete && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 mb-4">
              <Trash2 className="w-6 h-6 stroke-[2.2]" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900 mb-1">
              Move Lead to Deleted Section?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              Are you sure you want to move <strong>{leadToDelete.full_name}</strong> ({leadToDelete.email}) to the Deleted section?
            </p>
            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2 mb-6">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>This lead will <strong>NOT be permanently deleted</strong>. It will be stored safely in the <strong>Deleted Leads</strong> section, and you can restore it anytime with one click.</span>
            </div>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setLeadToDelete(null)}
                disabled={deletingLead}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSoftDeleteLead(leadToDelete.id)}
                disabled={deletingLead}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-md cursor-pointer flex items-center gap-1.5"
              >
                {deletingLead ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>{deletingLead ? 'Moving...' : 'Confirm Move to Deleted'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
