import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/poppins';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import type { ComponentProps, ElementRef, ReactNode } from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  DeviceEventEmitter,
  Easing,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAvailability } from '../../context/availability';
import { takeAcceptedJobs } from '../../lib/acceptedJobs';

/* ====================== CONFIG ====================== */

import { API_URL } from '../../../constants/server';
const TOKEN_KEY = 'technicianToken';
const TECH_KEY = 'technician';
const JOBS_CACHE_KEY = 'dashboardJobsCache';
const POLL_REQUESTS_MS = 10000;
const POLL_JOBS_MS = 20000;
const DEFAULT_TIMEOUT_MS = 12000;
const OTP_TIMEOUT_MS = 10000;

const F = {
  reg: 'Poppins_400Regular',
  med: 'Poppins_500Medium',
  semi: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
  black: 'Poppins_800ExtraBold',
};

/* ---------- design tokens ---------- */

const C = {
  bg: '#0b0b0e',
  surface: '#131318',
  raised: '#1a1a21',
  line: '#24242d',
  text: '#f4f4f6',
  body: '#c9cad2',
  muted: '#85858f',
  orange: '#ff7a00',
  orangeLight: '#ffa04d',
  orangeSoft: 'rgba(255,122,0,0.12)',
  orangeBorder: 'rgba(255,122,0,0.30)',
  success: '#4ade80',
  successSoft: 'rgba(74,222,128,0.10)',
  successBorder: 'rgba(74,222,128,0.28)',
  amber: '#fbbf24',
  amberSoft: 'rgba(251,191,36,0.10)',
  amberBorder: 'rgba(251,191,36,0.28)',
  blue: '#7db8ff',
  blueSoft: 'rgba(96,165,250,0.10)',
  blueBorder: 'rgba(96,165,250,0.28)',
  danger: '#ff7a7a',
  dangerBorder: 'rgba(255,122,122,0.28)',
  dark: '#0b0b0e',
};

const TECHNICIAN_EARNINGS: Record<string, number> = {
  painter: 400,
  electrician: 400,
  plumber: 300,
  carpenter: 350,
  'ac repair': 650,
  'appliance repair': 450,
  cleaner: 250,
  mechanic: 500,
  'pest control': 550,
  'cctv repair': 550,
  'lock repair': 300,
  housemaid: 350,
};

type IconName = ComponentProps<typeof Ionicons>['name'];

/* ====================== TYPES ====================== */

type Status = 'Assigned' | 'On The Way' | 'In Progress' | 'Completed' | 'Cancelled';

type Job = {
  id: string;
  service: string;
  issue: string;
  location: string;
  bookingDate: string;
  bookingTime?: string;
  status: Status;
  technicianId?: string;
  customerName?: string;
  customerPhone?: string;
  city?: string;
  state?: string;
  pincode?: string;
  latitude?: number | string;
  longitude?: number | string;
  reviewSubmitted?: boolean;
  userRating?: number;
  review?: string;
  completedAt?: string;
  createdAt?: any;
};

type Review = { id?: string; rating: number; review: string };

type CompletedData = { service: string; earning: number };

type ActionKind =
  | 'details'
  | 'chat'
  | 'call'
  | 'travel'
  | 'otp'
  | 'directions'
  | 'complete'
  | 'release';

type CallInit = RequestInit & { timeoutMs?: number };

const STATUS_STYLE: Record<string, { bg: string; fg: string; border: string }> = {
  Assigned: { bg: C.orangeSoft, fg: C.orangeLight, border: C.orangeBorder },
  'On The Way': { bg: C.blueSoft, fg: C.blue, border: C.blueBorder },
  'In Progress': { bg: C.amberSoft, fg: C.amber, border: C.amberBorder },
  Completed: { bg: C.successSoft, fg: C.success, border: C.successBorder },
};

const ACTIVE_ORDER: Status[] = ['In Progress', 'On The Way', 'Assigned'];

const STEPS: { status: Status; label: string }[] = [
  { status: 'Assigned', label: 'Assigned' },
  { status: 'On The Way', label: 'On the way' },
  { status: 'In Progress', label: 'Working' },
];

/* ====================== HELPERS ====================== */

const key = (service: string) => (service || '').trim().toLowerCase();
const earningFor = (service: string) => TECHNICIAN_EARNINGS[key(service)] ?? 0;

const serviceLabel = (service: string) => {
  const t = (service || 'Service').trim().toLowerCase();
  const sentence = t.charAt(0).toUpperCase() + t.slice(1);
  return sentence.replace(/^Ac\b/, 'AC').replace(/^Cctv\b/, 'CCTV');
};

// Indian digit grouping: 123456 -> 1,23,456
const inr = (n: number) => {
  const s = String(Math.round(n));
  if (s.length <= 3) return s;
  const last = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last}`;
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const indiaDateKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

// Any date string (YYYY-MM-DD or a full ISO timestamp) -> India calendar day YYYY-MM-DD
const toDay = (value?: string) => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const t = new Date(value);
  if (isNaN(t.getTime())) return value.slice(0, 10);
  return t.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
};

const addDays = (day: string, n: number) => {
  const t = new Date(`${day}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

const fmtDate = (d?: string) => {
  const day = toDay(d);
  if (!day) return '-';
  const t = new Date(`${day}T00:00:00`);
  if (isNaN(t.getTime())) return day;
  return `${DAYS[t.getDay()]}, ${t.getDate()} ${MONTHS[t.getMonth()]}`;
};

const relDate = (d: string | undefined, today: string) => {
  const day = toDay(d);
  if (day && day === today) return 'Today';
  if (day && day === addDays(today, 1)) return 'Tomorrow';
  return fmtDate(d);
};

const fmtTime = (t?: string) => {
  const m = (t || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return t || '';
  const h = parseInt(m[1], 10);
  if (h > 23) return t || '';
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
};

const whenText = (job: Job, today?: string) => {
  const date = today ? relDate(job.bookingDate, today) : fmtDate(job.bookingDate);
  const time = fmtTime(job.bookingTime);
  return time ? `${date} at ${time}` : date;
};

function getCreatedTime(job: Job): number {
  const c = job?.createdAt;
  if (!c) return 0;
  if (typeof c === 'object') {
    const sec = c.seconds ?? c._seconds;
    const ns = c.nanoseconds ?? c._nanoseconds ?? 0;
    if (sec !== undefined && sec !== null) return Number(sec) * 1000 + Number(ns) / 1e6;
  }
  if (typeof c === 'string') {
    const t = new Date(c).getTime();
    if (!isNaN(t)) return t;
  }
  if (typeof c === 'number') return c;
  return 0;
}

const greeting = () => {
  const h =
    Number(
      new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }),
    ) % 24;
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

// skip re-rendering when a poll returns exactly what we already show
const sameJobs = (a: Job[], b: Job[]) =>
  a.length === b.length && a.every((j, i) => JSON.stringify(j) === JSON.stringify(b[i]));

/* ====================== SCREEN ====================== */

export default function Dashboard() {
  const router = useRouter();
  const { online } = useAvailability();

  const [fontsLoaded, fontError] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
  });

  const [auth, setAuth] = useState<{ token: string; techId: string; name: string } | null>(null);
  const [requestCount, setRequestCount] = useState(0);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobsLoaded, setJobsLoaded] = useState(false);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Record<string, true>>({});
  const busyRef = useRef<Record<string, true>>({});

  const [detailsJob, setDetailsJob] = useState<Job | null>(null);

  /* ---- OTP state ---- */
  const [otpJobId, setOtpJobId] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const otpRef = useRef('');
  const [otpError, setOtpError] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const otpBusy = useRef(false);
  const otpToken = useRef(0); // bumped on every verify/cancel; stale replies are ignored
  const otpAbort = useRef<AbortController | null>(null);
  const otpRefs = useRef<(ElementRef<typeof TextInput> | null)[]>([]);
  const [otpFocus, setOtpFocus] = useState(0);

  const [completedPopup, setCompletedPopup] = useState<CompletedData | null>(null);

  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (toastTimer.current) clearTimeout(toastTimer.current);
      otpAbort.current?.abort();
    };
  }, []);

  const optimistic = useRef<Record<string, { job: Job; at: number }>>({});

  // local changes shown instantly; applied over server data until the server catches up
  const pending = useRef<Record<string, { status?: Status; removed?: boolean; at: number }>>({});
  const applyPending = (list: Job[]) => {
    const now = Date.now();
    Object.keys(pending.current).forEach((id) => {
      if (now - pending.current[id].at > 15000) delete pending.current[id];
    });
    return list.flatMap((j) => {
      const p = pending.current[j.id];
      if (!p) return [j];
      if (p.removed) return [];
      return [p.status ? { ...j, status: p.status } : j];
    });
  };

  const scrollRef = useRef<ElementRef<typeof ScrollView> | null>(null);
  useFocusEffect(
    useCallback(() => {
      const toTop = () => scrollRef.current?.scrollTo({ y: 0, animated: false });
      toTop();
      return toTop;
    }, []),
  );

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    if (!mounted.current) return;
    setToast({ msg, type });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  };

  const mergeOptimistic = useCallback((list: Job[]) => {
    const now = Date.now();
    const ids = new Set(list.map((j) => j.id));
    Object.keys(optimistic.current).forEach((id) => {
      if (ids.has(id) || now - optimistic.current[id].at > 30000) delete optimistic.current[id];
    });
    return [...Object.values(optimistic.current).map((o) => o.job), ...list];
  }, []);

  /* ---------- auth ---------- */
  useEffect(() => {
    (async () => {
      try {
        const [token, techRaw] = await Promise.all([
          AsyncStorage.getItem(TOKEN_KEY),
          AsyncStorage.getItem(TECH_KEY),
        ]);
        if (!token || !techRaw) {
          router.replace('/login' as any);
          return;
        }
        const tech = JSON.parse(techRaw);
        if (mounted.current) setAuth({ token, techId: tech.id, name: tech.name || 'Technician' });
      } catch {
        router.replace('/login' as any);
      }
    })();
  }, []);

  // show the last known jobs immediately while the fresh list loads
  useEffect(() => {
    if (!auth) return;
    AsyncStorage.getItem(`${JOBS_CACHE_KEY}:${auth.techId}`)
      .then((raw) => {
        if (!raw || !mounted.current) return;
        const cached: Job[] = JSON.parse(raw);
        if (!Array.isArray(cached)) return;
        setJobs((prev) => (prev.length ? prev : applyPending(cached)));
        setJobsLoaded(true);
      })
      .catch(() => {});
  }, [auth?.techId]);

  // if an accept fails on the New requests screen, drop the job we showed early
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('job-accept-failed', (id: string) => {
      delete optimistic.current[id];
      pending.current[id] = { removed: true, at: Date.now() };
      setJobs((prev) => prev.filter((j) => j.id !== id));
    });
    return () => sub.remove();
  }, []);

  // fetch with a timeout, so a slow server never leaves a spinner running forever
  const call = useCallback(
    async (path: string, init: CallInit = {}) => {
      const { timeoutMs = DEFAULT_TIMEOUT_MS, signal: outer, ...rest } = init;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      if (outer) {
        if (outer.aborted) ctrl.abort();
        else outer.addEventListener('abort', () => ctrl.abort());
      }
      try {
        const res = await fetch(`${API_URL}${path}`, {
          ...rest,
          signal: ctrl.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${auth?.token}`,
            ...(rest.headers || {}),
          },
        });
        let data: any = {};
        try {
          data = await res.json();
        } catch {}
        return { res, data };
      } finally {
        clearTimeout(timer);
      }
    },
    [auth],
  );

  /* ---------- loaders ---------- */
  const loadRequestCount = useCallback(async () => {
    if (!auth || !online) {
      setRequestCount(0);
      return;
    }
    try {
      const { res, data } = await call(`/technician/new-requests/${auth.techId}`);
      if (res.ok && data.success && mounted.current) setRequestCount((data.requests || []).length);
    } catch {}
  }, [auth, online, call]);

  const jobsSeq = useRef(0);
  const jobsInflight = useRef(0);

  const loadJobs = useCallback(
    async (force = false) => {
      if (!auth) return;
      if (!force && jobsInflight.current > 0) return; // a poll must not stack on a running request
      const seq = ++jobsSeq.current;
      jobsInflight.current++;
      try {
        const { res, data } = await call(`/technician/jobs/${auth.techId}`);
        if (seq !== jobsSeq.current || !mounted.current) return; // a newer request already answered
        if (res.status === 401) {
          await AsyncStorage.multiRemove([TOKEN_KEY, TECH_KEY]);
          router.replace('/login' as any);
          return;
        }
        if (!res.ok || !data.success) {
          setLoadError(data.message || `Could not load jobs (error ${res.status}).`);
          setJobsLoaded(true);
          return;
        }
        setLoadError(null);
        const list: Job[] = [...(data.jobs || [])];
        list.sort((a, b) => {
          const A = getCreatedTime(a);
          const B = getCreatedTime(b);
          if (A === 0 && B === 0) return 0;
          if (A === 0) return 1;
          if (B === 0) return -1;
          return B - A;
        });
        const next = applyPending(mergeOptimistic(list));
        setJobs((prev) => (sameJobs(prev, next) ? prev : next));
        setJobsLoaded(true);
        AsyncStorage.setItem(`${JOBS_CACHE_KEY}:${auth.techId}`, JSON.stringify(next.slice(0, 60))).catch(
          () => {},
        );
      } catch {
        if (seq !== jobsSeq.current || !mounted.current) return;
        setLoadError('Cannot reach the server. Check your internet and try again.');
        setJobsLoaded(true);
      } finally {
        jobsInflight.current--;
      }
    },
    [auth, call, mergeOptimistic],
  );

  const loadReviews = useCallback(async () => {
    if (!auth) return;
    try {
      const { data } = await call(`/technician/reviews/${auth.techId}`);
      if (data.success && mounted.current) setReviews(data.reviews || []);
    } catch {}
  }, [auth, call]);

  // all three requests start together; each one paints as soon as it arrives
  const loadAll = useCallback(async () => {
    await Promise.all([loadJobs(true), loadReviews(), loadRequestCount()]);
  }, [loadJobs, loadReviews, loadRequestCount]);

  useFocusEffect(
    useCallback(() => {
      if (!auth) return;

      const fresh = takeAcceptedJobs();
      if (fresh.length) {
        const mapped: Job[] = fresh.map((j: any) => ({ ...j, status: 'Assigned' as Status }));
        mapped.forEach((j) => {
          optimistic.current[j.id] = { job: j, at: Date.now() };
        });
        setJobs((prev) => [...mapped, ...prev.filter((p) => !mapped.some((m) => m.id === p.id))]);
      }

      loadAll();

      // polling only while the app is on screen
      const active = () => AppState.currentState === 'active';
      const reqTimer = setInterval(() => active() && loadRequestCount(), POLL_REQUESTS_MS);
      const jobTimer = setInterval(() => active() && loadJobs(), POLL_JOBS_MS);
      const appSub = AppState.addEventListener('change', (st) => {
        if (st === 'active') loadAll();
      });
      return () => {
        clearInterval(reqTimer);
        clearInterval(jobTimer);
        appSub.remove();
      };
    }, [auth, online, loadAll, loadRequestCount, loadJobs]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    if (mounted.current) setRefreshing(false);
  };

  /* ---------- actions ---------- */
  const setBusy = (id: string, on: boolean) => {
    if (on) busyRef.current[id] = true;
    else delete busyRef.current[id];
    setBusyIds({ ...busyRef.current });
  };

  const setLocalStatus = (id: string, status: Status) => {
    pending.current[id] = { status, at: Date.now() };
    if (optimistic.current[id]) {
      optimistic.current[id].job = { ...optimistic.current[id].job, status };
    }
    setJobs((prev) =>
      prev.map((j) =>
        j.id === id
          ? { ...j, status, completedAt: status === 'Completed' ? indiaDateKey() : j.completedAt }
          : j,
      ),
    );
  };

  const updateStatus = async (id: string, status: Status) => {
    if (busyRef.current[id]) return; // ignore double taps
    const job = jobs.find((j) => j.id === id);
    const previous = job?.status;

    // instant: show the new state first, confirm with the server in the background
    setBusy(id, true);
    setLocalStatus(id, status);
    try {
      const { data } = await call(`/technician/status/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status,
          completedAt: status === 'Completed' ? indiaDateKey() : null,
        }),
      });
      delete pending.current[id];
      if (data.success) {
        if (status === 'Completed' && job) {
          setCompletedPopup({ service: job.service, earning: earningFor(job.service) });
        } else {
          showToast(data.message || 'Status updated');
        }
      } else {
        if (previous) setLocalStatus(id, previous); // roll the card back
        delete pending.current[id];
        showToast(data.message || 'Status update failed', 'error');
      }
    } catch {
      if (previous) setLocalStatus(id, previous);
      delete pending.current[id];
      showToast('Status update failed. Check your connection.', 'error');
    } finally {
      if (mounted.current) setBusy(id, false);
      loadJobs(true);
    }
  };

  const releaseJob = (id: string) => {
    if (busyRef.current[id]) return;
    Alert.alert('Release job?', 'This job will go back to nearby requests.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Release',
        style: 'destructive',
        onPress: async () => {
          // instant: remove the card first, confirm in the background
          const snapshot = jobs.find((j) => j.id === id);
          pending.current[id] = { removed: true, at: Date.now() };
          delete optimistic.current[id];
          setJobs((prev) => prev.filter((j) => j.id !== id));
          try {
            const { res, data } = await call(`/technician/cancel-job/${id}`, { method: 'PUT' });
            if (res.ok && data.success) {
              showToast(data.message || 'Job released successfully.');
              loadJobs(true);
              loadRequestCount();
            } else {
              delete pending.current[id];
              if (snapshot) setJobs((prev) => [snapshot, ...prev]);
              showToast(data.message || 'Unable to release this job.', 'error');
            }
          } catch {
            delete pending.current[id];
            if (snapshot) setJobs((prev) => [snapshot, ...prev]);
            showToast('Unable to connect to the server.', 'error');
          }
        },
      },
    ]);
  };

  const openDirections = (job: Job) => {
    const lat = Number(job.latitude);
    const lng = Number(job.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return showToast('Customer location is not available.', 'error');
    }
    Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`,
    ).catch(() => showToast('Could not open maps.', 'error'));
  };

  const callCustomer = (job: Job) => {
    if (!job.customerPhone) return showToast('Customer phone is not available.', 'error');
    Linking.openURL(`tel:${job.customerPhone}`).catch(() => showToast('Could not open the dialer.', 'error'));
  };

  const openChat = (job: Job) => {
    router.push({
      pathname: '/chat' as any,
      params: {
        bookingId: job.id,
        customerName: job.customerName || 'Customer',
        service: job.service || 'Service',
      },
    });
  };

  /* ---------- OTP ---------- */
  const writeOtp = (v: string) => {
    otpRef.current = v;
    setOtp(v);
  };

  const openOtp = (id: string) => {
    otpToken.current++;
    otpAbort.current?.abort();
    otpBusy.current = false;
    setOtpLoading(false);
    setOtpJobId(id);
    writeOtp('');
    setOtpError('');
    setOtpFocus(0);
  };

  // Cancel = stop the request and ignore whatever it answers later
  const closeOtp = () => {
    otpToken.current++;
    otpAbort.current?.abort();
    otpAbort.current = null;
    otpBusy.current = false;
    setOtpLoading(false);
    setOtpJobId(null);
    writeOtp('');
    setOtpError('');
  };

  const verifyOtp = async (code: string = otpRef.current) => {
    if (otpBusy.current) return;
    if (!code) return setOtpError('Please enter the customer OTP.');
    if (!/^\d{4}$/.test(code)) return setOtpError('OTP must be exactly 4 digits.');
    const jobId = otpJobId;
    if (!jobId) return setOtpError('Booking information is missing.');

    const token = ++otpToken.current;
    const ctrl = new AbortController();
    otpAbort.current = ctrl;
    otpBusy.current = true;
    setOtpLoading(true);
    setOtpError('');

    try {
      const { data } = await call(`/technician/status/${jobId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'In Progress', otp: code }),
        signal: ctrl.signal,
        timeoutMs: OTP_TIMEOUT_MS,
      });
      if (token !== otpToken.current) return; // cancelled or replaced: ignore this answer
      if (data.success) {
        closeOtp();
        setLocalStatus(jobId, 'In Progress');
        delete pending.current[jobId];
        showToast(data.message || 'OTP verified. Job started.');
        loadJobs(true);
      } else {
        setOtpError(data.message || 'Invalid customer OTP.');
        writeOtp('');
        setOtpFocus(0);
        otpRefs.current[0]?.focus();
      }
    } catch {
      if (token !== otpToken.current) return;
      setOtpError(
        ctrl.signal.aborted ? 'Server is slow. Please try again.' : 'Unable to verify OTP. Please try again.',
      );
    } finally {
      if (token === otpToken.current) {
        otpBusy.current = false;
        setOtpLoading(false);
      }
    }
  };

  const onOtpChange = (i: number, txt: string) => {
    setOtpError('');
    const clean = txt.replace(/\D/g, '');
    if (!clean) {
      const cur = otpRef.current;
      writeOtp(cur.slice(0, i) + cur.slice(i + 1));
      return;
    }
    // pasted or auto-filled code
    if (clean.length >= 3) {
      const full = clean.slice(0, 4);
      writeOtp(full);
      otpRefs.current[Math.min(full.length, 3)]?.focus();
      if (full.length === 4) verifyOtp(full);
      return;
    }
    const d = clean.slice(-1);
    const cur = otpRef.current;
    const pos = Math.min(i, cur.length);
    const next = (cur.slice(0, pos) + d + cur.slice(pos + 1)).slice(0, 4);
    writeOtp(next);
    otpRefs.current[Math.min(pos + 1, 3)]?.focus();
    if (next.length === 4) verifyOtp(next); // verify as soon as the 4th digit lands
  };

  const onOtpKey = (i: number, k: string) => {
    if (k === 'Backspace' && !otpRef.current[i] && i > 0) {
      writeOtp(otpRef.current.slice(0, i - 1));
      otpRefs.current[i - 1]?.focus();
    }
  };

  /* ---------- action dispatch (stable identity so cards can be memoized) ---------- */
  const actions: Record<ActionKind, (j: Job) => void> = {
    details: (j) => setDetailsJob(j),
    chat: openChat,
    call: callCustomer,
    travel: (j) => updateStatus(j.id, 'On The Way'),
    otp: (j) => openOtp(j.id),
    directions: openDirections,
    complete: (j) => updateStatus(j.id, 'Completed'),
    release: (j) => releaseJob(j.id),
  };
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const dispatch = useCallback((kind: ActionKind, job: Job) => actionsRef.current[kind](job), []);

  /* ---------- derived ---------- */
  const today = indiaDateKey();

  const { activeJobs, completedTodayCount, todayEarning, inProgressToday, inProgressLater } = useMemo(() => {
    const done = jobs.filter((j) => j.status === 'Completed' && toDay(j.completedAt) === today);
    const active = jobs
      .filter((j) => ACTIVE_ORDER.includes(j.status))
      .sort((a, b) => ACTIVE_ORDER.indexOf(a.status) - ACTIVE_ORDER.indexOf(b.status));
    return {
      activeJobs: active,
      completedTodayCount: done.length,
      todayEarning: done.reduce((sum, j) => sum + earningFor(j.service), 0),
      // ongoing work: due today (or overdue), or already started
      inProgressToday: active.filter((j) => toDay(j.bookingDate) <= today || j.status === 'In Progress').length,
      // booked for a future date and not started yet
      inProgressLater: active.filter((j) => toDay(j.bookingDate) > today && j.status !== 'In Progress').length,
    };
  }, [jobs, today]);

  const avgRating = useMemo(
    () => (reviews.length ? reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / reviews.length : 0),
    [reviews],
  );

  if (!(fontsLoaded || fontError) || !auth) {
    return (
      <View style={[s.screen, s.center]}>
        <ActivityIndicator size="large" color={C.orange} />
      </View>
    );
  }

  const hasRequests = online && requestCount > 0;
  const num = (n: number) => (jobsLoaded ? String(n) : '-');

  return (
    <View style={s.screen}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={C.orange}
            colors={[C.orange]}
            progressBackgroundColor={C.raised}
          />
        }
      >
        {/* ============ HEADER ============ */}
        <View style={s.header}>
          <View style={s.headerText}>
            <Text style={s.greetSmall}>{greeting()}</Text>
            <Text style={s.greetName} numberOfLines={1}>
              {auth.name}
            </Text>
          </View>
          <View style={[s.presence, online && s.presenceOn]}>
            <View style={[s.presenceDot, { backgroundColor: online ? C.success : C.muted }]} />
            <Text style={[s.presenceText, { color: online ? C.success : C.muted }]}>
              {online ? 'Available' : 'Offline'}
            </Text>
          </View>
        </View>

        {/* ============ LOAD ERROR ============ */}
        {loadError ? (
          <View style={s.errorBanner}>
            <Ionicons name="alert-circle" size={18} color={C.amber} />
            <Text style={s.errorText} numberOfLines={3}>
              {loadError}
            </Text>
            <Pressable onPress={onRefresh} hitSlop={8} style={s.retryBtn}>
              <Text style={s.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        {/* ============ TODAY ============ */}
        <View style={s.today}>
          <View style={s.todayHead}>
            <Text style={s.todayLabel}>Today’s earnings</Text>
            <Text style={s.todayDate}>{fmtDate(today)}</Text>
          </View>

          <View style={s.todayRow}>
            <Text style={s.todayCurrency}>₹</Text>
            <Text style={s.todayValue} numberOfLines={1} adjustsFontSizeToFit>
              {inr(todayEarning)}
            </Text>
          </View>

          <View style={s.ledger}>
            <LedgerRow icon="flash" tone="orange" label="Jobs in Progress Today" value={num(inProgressToday)} />
            <LedgerRow icon="calendar" tone="blue" label="Jobs in Progress for Later" value={num(inProgressLater)} />
            <LedgerRow
              icon="checkmark-circle"
              tone="green"
              label="Jobs Completed Today"
              value={num(completedTodayCount)}
            />
           <LedgerRow
              icon="star"
              tone="amber"
              label="My Average Rating"
              value={avgRating > 0 ? avgRating.toFixed(1) : '-'}
              suffix={reviews.length ? `(${reviews.length})` : undefined}
              valueColor={C.amber}
              last
            />
          </View>
        </View>

        {/* ============ REQUESTS ============ */}
        <Pressable
          onPress={() => router.navigate('/new-requests' as any)}
          style={({ pressed }) => [
            s.requests,
            hasRequests ? s.requestsHot : s.requestsIdle,
            pressed && { opacity: 0.88 },
          ]}
        >
          <View style={[s.requestsIcon, hasRequests && s.requestsIconHot]}>
            <Ionicons
              name={!online ? 'cloud-offline-outline' : hasRequests ? 'notifications' : 'notifications-outline'}
              size={20}
              color={hasRequests ? C.orange : C.muted}
            />
          </View>
          <View style={s.requestsText}>
            <Text style={s.requestsTitle} numberOfLines={1}>
              {!online
                ? 'You’re offline'
                : hasRequests
                ? `${requestCount} new request${requestCount > 1 ? 's' : ''} nearby`
                : 'No new requests'}
            </Text>
            <Text style={s.requestsSub} numberOfLines={1}>
              {!online
                ? 'Go available to receive jobs'
                : hasRequests
                ? 'Tap to review and accept'
                : 'We’ll notify you when one arrives'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={hasRequests ? C.orange : C.muted} />
        </Pressable>

        {/* ============ ACTIVE JOBS ============ */}
        <View style={s.section}>
          <SectionHeader
            title="Active jobs"
            action="History"
            onAction={() => router.navigate('/job-history' as any)}
          />

          {!jobsLoaded ? (
            <View style={s.loadingCard}>
              <ActivityIndicator color={C.orange} />
              <Text style={s.loadingText}>Loading your jobs…</Text>
            </View>
          ) : activeJobs.length === 0 ? (
            <EmptyState
              icon="construct-outline"
              title="Nothing in progress"
              text="Jobs you accept appear here, ready to start."
              action="Find jobs"
              onAction={() => router.navigate('/new-requests' as any)}
            />
          ) : (
            <View style={s.stack}>
              {activeJobs.map((j) => (
                <JobCard key={j.id} job={j} today={today} busy={!!busyIds[j.id]} dispatch={dispatch} />
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* ============ DETAILS SHEET ============ */}
      <Modal
        visible={!!detailsJob}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setDetailsJob(null)}
      >
        <View style={s.sheetRoot}>
          <Pressable style={s.backdrop} onPress={() => setDetailsJob(null)} />
          <View style={s.sheet}>
            <View style={s.handleZone}>
              <View style={s.handle} />
            </View>

            {detailsJob && (
              <>
                <View style={s.sheetHeader}>
                  <View style={s.sheetHeadText}>
                    <Text style={s.sheetTitle} numberOfLines={1}>
                      {serviceLabel(detailsJob.service)}
                    </Text>
                    <Text style={s.sheetSub} numberOfLines={1}>
                      {whenText(detailsJob, today)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setDetailsJob(null)}
                    hitSlop={8}
                    accessibilityLabel="Close details"
                    style={({ pressed }) => [s.closeBtn, pressed && { opacity: 0.7 }]}
                  >
                    <Ionicons name="close" size={20} color={C.text} />
                  </Pressable>
                </View>

                <ScrollView
                  style={s.sheetScroll}
                  contentContainerStyle={s.sheetBody}
                  showsVerticalScrollIndicator={false}
                >
                  <DetailRow label="Customer" value={detailsJob.customerName} />
                  <DetailRow
                    label="Phone"
                    value={detailsJob.customerPhone}
                    action={
                      detailsJob.customerPhone ? (
                        <Pressable
                          onPress={() => callCustomer(detailsJob)}
                          style={({ pressed }) => [s.callChip, pressed && { opacity: 0.8 }]}
                        >
                          <Ionicons name="call" size={14} color={C.success} />
                          <Text style={s.callChipText}>Call</Text>
                        </Pressable>
                      ) : undefined
                    }
                  />
                  <DetailRow label="Issue" value={detailsJob.issue} />
                  <DetailRow label="Address" value={detailsJob.location} />
                  <DetailRow
                    label="City, state, pincode"
                    value={[detailsJob.city, detailsJob.state, detailsJob.pincode].filter(Boolean).join(', ')}
                  />
                  <DetailRow label="Status" value={detailsJob.status} last />
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* ============ OTP MODAL ============ */}
      <Modal
        visible={!!otpJobId}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closeOtp}
        onShow={() => {
          setTimeout(() => otpRefs.current[0]?.focus(), 150);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={s.overlay}
        >
          <View style={s.otpCard}>
            <Pressable
              onPress={closeOtp}
              hitSlop={8}
              accessibilityLabel="Close"
              style={({ pressed }) => [s.closeBtn, s.otpClose, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="close" size={20} color={C.text} />
            </Pressable>

            <View style={s.otpIcon}>
              <Ionicons name="shield-checkmark" size={28} color={C.orange} />
            </View>
            <Text style={s.otpHeading}>Start the job</Text>
            <Text style={s.otpDesc}>Ask the customer for their 4-digit service OTP.</Text>

            <View style={s.otpBoxes}>
              {[0, 1, 2, 3].map((i) => (
                <TextInput
                  key={i}
                  ref={(r) => {
                    otpRefs.current[i] = r;
                  }}
                  value={otp[i] ?? ''}
                  onChangeText={(txt) => onOtpChange(i, txt)}
                  onKeyPress={(e) => onOtpKey(i, e.nativeEvent.key)}
                  onFocus={() => setOtpFocus(i)}
                  onSubmitEditing={() => verifyOtp()}
                  editable={!otpLoading}
                  keyboardType="number-pad"
                  maxLength={4}
                  selectTextOnFocus
                  caretHidden
                  selectionColor={C.orange}
                  style={[
                    s.otpBox,
                    s.otpCellText,
                    otpFocus === i && !otpError && s.otpBoxActive,
                    !!otpError && s.otpBoxError,
                  ]}
                />
              ))}
            </View>
            <Text style={s.otpError}>{otpError}</Text>

            <View style={s.otpActions}>
              <Btn label="Cancel" variant="ghost" onPress={closeOtp} style={s.flex1} />
              <Btn
                label="Verify"
                icon="checkmark-circle"
                onPress={() => verifyOtp()}
                loading={otpLoading}
                style={s.flex1}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ============ JOB COMPLETED POPUP ============ */}
      <CompletedPopup data={completedPopup} onClose={() => setCompletedPopup(null)} />

      {/* ============ TOAST ============ */}
      {toast ? (
        <View pointerEvents="none" style={s.toastWrap}>
          <View
            style={[
              s.toast,
              { borderColor: toast.type === 'success' ? C.successBorder : C.dangerBorder },
            ]}
          >
            <Ionicons
              name={toast.type === 'success' ? 'checkmark-circle' : 'alert-circle'}
              size={18}
              color={toast.type === 'success' ? C.success : C.danger}
            />
            <Text style={s.toastText} numberOfLines={2}>
              {toast.msg}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/* ====================== COMPONENTS ====================== */

function CompletedPopup({
  data,
  onClose,
}: {
  data: CompletedData | null;
  onClose: () => void;
}) {
  const fade = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!data) return;

    fade.setValue(0);
    pop.setValue(0);
    ring.setValue(0);
    burst.setValue(0);

    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.spring(pop, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }),
      Animated.timing(ring, {
        toValue: 1,
        duration: 800,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(burst, {
        toValue: 1,
        duration: 800,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(onClose, 3000);
    return () => clearTimeout(timer);
  }, [data]);

  const ringScale = ring.interpolate({ inputRange: [0, 1], outputRange: [0.6, 2.2] });
  const ringOpacity = ring.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] });

  const particles = Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 2;
    return {
      x: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * 90] }),
      y: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * 90] }),
      opacity: burst.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
      color: i % 2 === 0 ? C.orange : C.success,
    };
  });

  return (
    <Modal visible={!!data} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[s.doneOverlay, { opacity: fade }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={s.doneCard}>
          <View style={s.doneIconZone}>
            <Animated.View
              style={[s.doneRing, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
            />

            {particles.map((p, i) => (
              <Animated.View
                key={i}
                style={[
                  s.doneParticle,
                  {
                    backgroundColor: p.color,
                    opacity: p.opacity,
                    transform: [{ translateX: p.x }, { translateY: p.y }],
                  },
                ]}
              />
            ))}

            <Animated.View style={[s.doneCircle, { transform: [{ scale: pop }] }]}>
              <Ionicons name="checkmark" size={46} color={C.dark} />
            </Animated.View>
          </View>

          <Text style={s.doneTitle}>Job completed!</Text>
          <Text style={s.doneService}>{data ? serviceLabel(data.service) : ''}</Text>

          <View style={s.doneEarn}>
            <Text style={s.doneEarnLabel}>You earned</Text>
            <Text style={s.doneEarnValue}>₹{inr(data?.earning ?? 0)}</Text>
          </View>

          <Btn label="Done" icon="checkmark-circle" onPress={onClose} style={{ alignSelf: 'stretch' }} />
        </View>
      </Animated.View>
    </Modal>
  );
}

function LedgerRow({
  icon,
  tone,
  label,
  value,
  suffix,
  valueColor,
  last,
}: {
  icon: IconName;
  tone: 'green' | 'amber' | 'orange' | 'blue';
  label: string;
  value: string;
  suffix?: string;
  valueColor?: string;
  last?: boolean;
}) {
  const color =
    tone === 'green' ? C.success : tone === 'amber' ? C.amber : tone === 'blue' ? C.blue : C.orangeLight;
  return (
    <View style={[s.ledgerRow, !last && s.ledgerRowLine]}>
      <View style={s.ledgerIcon}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <Text style={s.ledgerLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[s.ledgerValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
      {suffix ? <Text style={s.ledgerSuffix}>{suffix}</Text> : null}
    </View>
  );
}

function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={s.sectionRow}>
      <Text style={s.h2}>{title}</Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={12} style={s.sectionActionRow}>
          <Text style={s.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function EmptyState({
  icon,
  title,
  text,
  action,
  onAction,
}: {
  icon: IconName;
  title: string;
  text: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={s.empty}>
      <Ionicons name={icon} size={30} color={C.muted} />
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyText}>{text}</Text>
      {action ? (
        <Pressable onPress={onAction} style={s.emptyBtn}>
          <Text style={s.emptyBtnText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function DetailRow({
  label,
  value,
  action,
  last,
}: {
  label: string;
  value?: string | null;
  action?: ReactNode;
  last?: boolean;
}) {
  return (
    <View style={[s.detailRow, !last && s.detailRowLine]}>
      <View style={s.detailText}>
        <Text style={s.detailLabel}>{label}</Text>
        <Text style={s.detailValue}>{value || '-'}</Text>
      </View>
      {action}
    </View>
  );
}

/* ---------- job card ---------- */

type JobCardProps = {
  job: Job;
  today: string;
  busy: boolean;
  dispatch: (kind: ActionKind, job: Job) => void;
};

const JobCard = memo(function JobCard({ job, today, busy, dispatch }: JobCardProps) {
  const st = STATUS_STYLE[job.status] ?? STATUS_STYLE.Assigned;
  const stepIndex = Math.max(0, STEPS.findIndex((x) => x.status === job.status));
  const due = toDay(job.bookingDate) <= today;
  const time = fmtTime(job.bookingTime);
  const day = relDate(job.bookingDate, today);
  const name = (job.customerName || 'Customer').trim();
  const live = job.status === 'On The Way' || job.status === 'In Progress';

  return (
    <View style={[jc.card, live && { borderColor: st.border }]}>
      {/* eyebrow: service + status */}
      <View style={jc.top}>
        <Text style={jc.service} numberOfLines={1}>
          {serviceLabel(job.service)}
        </Text>
        <View style={jc.status}>
          <View style={[jc.statusDot, { backgroundColor: st.fg }]} />
          <Text style={[jc.statusText, { color: st.fg }]} numberOfLines={1}>
            {job.status}
          </Text>
        </View>
      </View>

      {/* headline + earning */}
      <View style={jc.headline}>
        <Text style={jc.title} numberOfLines={2}>
          {job.issue || 'Service request'}
        </Text>
        <View style={jc.earn}>
          <Text style={jc.earnValue}>₹{inr(earningFor(job.service))}</Text>
          <Text style={jc.earnLabel}>You earn</Text>
        </View>
      </View>

      {/* schedule + location */}
      <View style={jc.meta}>
        <View style={jc.metaRow}>
          <View style={[jc.metaIcon, due && jc.metaIconHot]}>
            <Ionicons name="time-outline" size={16} color={due ? C.orangeLight : C.muted} />
          </View>
          <View style={jc.metaText}>
            <Text style={jc.metaLabel}>Scheduled</Text>
            <Text style={[jc.metaValue, due && { color: C.orangeLight }]} numberOfLines={1}>
              {day}
              {time ? `  ·  ${time}` : ''}
            </Text>
          </View>
        </View>
        <View style={jc.metaRow}>
          <View style={jc.metaIcon}>
            <Ionicons name="location-outline" size={16} color={C.muted} />
          </View>
          <View style={jc.metaText}>
            <Text style={jc.metaLabel}>Location</Text>
            <Text style={jc.metaValue} numberOfLines={2}>
              {job.location || '-'}
            </Text>
          </View>
        </View>
      </View>

      {/* customer */}
      <View style={jc.customer}>
        <View style={jc.avatar}>
          <Text style={jc.avatarText}>{name.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={jc.customerText}>
          <Text style={jc.customerName} numberOfLines={1}>
            {name}
          </Text>
          <Text style={jc.customerSub}>Customer</Text>
        </View>
        <View style={jc.iconRow}>
          {!!job.customerPhone && (
            <IconAction icon="call-outline" label="Call customer" onPress={() => dispatch('call', job)} />
          )}
          <IconAction icon="chatbubble-ellipses-outline" label="Chat" onPress={() => dispatch('chat', job)} />
          <IconAction icon="information-circle-outline" label="Details" onPress={() => dispatch('details', job)} />
        </View>
      </View>

      {/* progress */}
      <View style={jc.track}>
        {STEPS.map((step, i) => {
          const done = i < stepIndex;
          const current = i === stepIndex;
          const first = i === 0;
          const last = i === STEPS.length - 1;
          return (
            <View key={step.status} style={jc.trackItem}>
              <View style={jc.trackRow}>
                <View style={[jc.trackLine, i <= stepIndex && jc.trackLineOn, first && jc.trackLineHidden]} />
                <View style={[jc.dot, (done || current) && jc.dotOn, current && jc.dotCurrent]}>
                  {done ? <Ionicons name="checkmark" size={9} color={C.dark} /> : null}
                </View>
                <View style={[jc.trackLine, done && jc.trackLineOn, last && jc.trackLineHidden]} />
              </View>
              <Text style={[jc.trackLabel, current && jc.trackLabelOn]} numberOfLines={1}>
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>

      {/* actions */}
      <View style={s.actions}>
        {job.status === 'Assigned' ? (
          <>
            <Btn label="Start travel" icon="navigate" onPress={() => dispatch('travel', job)} loading={busy} />
            <TextLink label="Release job" onPress={() => dispatch('release', job)} disabled={busy} />
          </>
        ) : job.status === 'On The Way' ? (
          <>
            <View style={s.btnRow}>
              <Btn
                label="Directions"
                icon="map-outline"
                variant="ghost"
                onPress={() => dispatch('directions', job)}
                style={s.flex1}
              />
              <Btn
                label="Start with OTP"
                icon="key"
                onPress={() => dispatch('otp', job)}
                disabled={busy}
                style={s.flex1}
              />
            </View>
            <TextLink label="Release job" onPress={() => dispatch('release', job)} disabled={busy} />
          </>
        ) : job.status === 'In Progress' ? (
          <Btn label="Complete job" icon="checkmark-circle" onPress={() => dispatch('complete', job)} loading={busy} />
        ) : null}
      </View>
    </View>
  );
});

function IconAction({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [jc.iconBtn, pressed && { opacity: 0.6, transform: [{ scale: 0.94 }] }]}
    >
      <Ionicons name={icon} size={18} color={C.body} />
    </Pressable>
  );
}

/* ---------- job card styles ---------- */

const jc = StyleSheet.create({
  card: {
    padding: 20,
    borderRadius: 22,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
  },

  /* eyebrow */
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  service: {
    flexShrink: 1,
    color: C.muted,
    fontFamily: F.semi,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontFamily: F.semi, fontSize: 12, lineHeight: 18 },

  /* headline */
  headline: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, marginTop: 10 },
  title: {
    flex: 1,
    color: C.text,
    fontFamily: F.bold,
    fontSize: 20,
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  earn: { alignItems: 'flex-end', paddingTop: 1 },
  earnValue: { color: C.success, fontFamily: F.black, fontSize: 20, lineHeight: 28, letterSpacing: -0.3 },
  earnLabel: { color: C.muted, fontFamily: F.med, fontSize: 11, lineHeight: 16 },

  /* schedule + location */
  meta: { marginTop: 18, gap: 14 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  metaIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
  },
  metaIconHot: { backgroundColor: C.orangeSoft },
  metaText: { flex: 1 },
  metaLabel: { color: C.muted, fontFamily: F.med, fontSize: 11, lineHeight: 16 },
  metaValue: { color: C.body, fontFamily: F.semi, fontSize: 14, lineHeight: 21 },

  /* customer */
  customer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.line,
  },
  avatarText: { color: C.orangeLight, fontFamily: F.bold, fontSize: 15, lineHeight: 22 },
  customerText: { flex: 1 },
  customerName: { color: C.text, fontFamily: F.semi, fontSize: 14, lineHeight: 20 },
  customerSub: { color: C.muted, fontFamily: F.reg, fontSize: 11, lineHeight: 16 },
  iconRow: { flexDirection: 'row', gap: 4 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
  },

  /* progress */
  track: { flexDirection: 'row', marginTop: 20 },
  trackItem: { flex: 1, alignItems: 'center', gap: 8 },
  trackRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  trackLine: { flex: 1, height: 2, backgroundColor: C.line },
  trackLineOn: { backgroundColor: C.orange },
  trackLineHidden: { backgroundColor: 'transparent' },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
    borderWidth: 2,
    borderColor: C.line,
  },
  dotOn: { backgroundColor: C.orange, borderColor: C.orange },
  dotCurrent: { borderColor: C.orangeSoft, borderWidth: 4, backgroundColor: C.orange },
  trackLabel: { color: C.muted, fontFamily: F.med, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  trackLabelOn: { color: C.orangeLight, fontFamily: F.semi },
});

function TextLink({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [s.textLink, (pressed || disabled) && { opacity: 0.5 }]}
    >
      <Text style={s.textLinkText}>{label}</Text>
    </Pressable>
  );
}

const btnVariants = {
  primary: { bg: C.orange, border: C.orange, fg: C.dark, spinner: C.dark },
  soft: { bg: C.orangeSoft, border: C.orangeBorder, fg: C.orangeLight, spinner: C.orange },
  ghost: { bg: 'transparent', border: C.line, fg: C.text, spinner: C.orange },
  muted: { bg: C.raised, border: C.line, fg: C.muted, spinner: C.orange },
};

function Btn({
  label,
  icon,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
}: {
  label: string;
  icon?: IconName;
  onPress?: () => void;
  variant?: keyof typeof btnVariants;
  disabled?: boolean;
  loading?: boolean;
  style?: object;
}) {
  const v = btnVariants[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: v.bg, borderColor: v.border },
        style,
        pressed && { transform: [{ scale: 0.98 }] },
        disabled && variant !== 'muted' && { opacity: 0.55 },
      ]}
    >
      {loading ? (
        // dark spinner on the solid-orange button (orange on orange would vanish), orange everywhere else
        <ActivityIndicator color={v.spinner} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={v.fg} /> : null}
          <Text style={[s.btnText, { color: v.fg }]} numberOfLines={1}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/* ======================== STYLES ======================== */

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  flex1: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 64, gap: 28 },
  section: { gap: 0 },
  stack: { gap: 16 },

  /* header */
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerText: { flex: 1 },
  greetSmall: { color: C.muted, fontFamily: F.med, fontSize: 13, lineHeight: 20 },
  greetName: { color: C.orange, fontFamily: F.bold, fontSize: 24, lineHeight: 34, letterSpacing: -0.4 },
  presence: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.line,
  },
  presenceOn: { backgroundColor: C.successSoft, borderColor: C.successBorder },
  presenceDot: { width: 8, height: 8, borderRadius: 4 },
  presenceText: { fontFamily: F.semi, fontSize: 12, lineHeight: 18 },

  /* load error */
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 8,
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: C.amberSoft,
    borderWidth: 1,
    borderColor: C.amberBorder,
  },
  errorText: { flex: 1, color: C.text, fontFamily: F.med, fontSize: 12, lineHeight: 18 },
  retryBtn: {
    minWidth: 64,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.line,
  },
  retryText: { color: C.text, fontFamily: F.semi, fontSize: 12, lineHeight: 18 },

  /* today */
  today: {
    padding: 22,
    borderRadius: 24,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
  },
  todayHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  todayLabel: { flexShrink: 1, color: C.body, fontFamily: F.semi, fontSize: 14, lineHeight: 22 },
  todayDate: { color: C.muted, fontFamily: F.med, fontSize: 12, lineHeight: 18 },
  todayRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4, marginTop: 8 },
  todayCurrency: { color: C.orangeLight, fontFamily: F.semi, fontSize: 24, lineHeight: 62 },
  todayValue: {
    flexShrink: 1,
    color: C.text,
    fontFamily: F.black,
    fontSize: 48,
    lineHeight: 62,
    letterSpacing: -1.5,
  },
  ledger: { marginTop: 16, borderTopWidth: 1, borderTopColor: C.line },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  ledgerRowLine: { borderBottomWidth: 1, borderBottomColor: C.line },
  ledgerIcon: { width: 22, alignItems: 'center' },
  ledgerLabel: { flex: 1, color: C.body, fontFamily: F.med, fontSize: 14, lineHeight: 22 },
  ledgerValue: { color: C.text, fontFamily: F.bold, fontSize: 17, lineHeight: 26 },
  ledgerSuffix: { color: C.muted, fontFamily: F.med, fontSize: 12, lineHeight: 18 },

  /* requests */
  requests: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 20,
    backgroundColor: C.surface,
    borderWidth: 1.5,
  },
  requestsIdle: { borderColor: C.line },
  requestsHot: {
    borderColor: C.orange,
    shadowColor: C.orange,
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
  },
  requestsIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
  },
  requestsIconHot: { backgroundColor: C.orangeSoft },
  requestsText: { flex: 1, gap: 1 },
  requestsTitle: { color: C.text, fontFamily: F.semi, fontSize: 15, lineHeight: 22 },
  requestsSub: { color: C.muted, fontFamily: F.reg, fontSize: 12, lineHeight: 18 },

  /* sections */
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  h2: { color: C.text, fontFamily: F.bold, fontSize: 19, lineHeight: 28, letterSpacing: -0.3 },
  sectionActionRow: { minHeight: 32, justifyContent: 'center' },
  sectionAction: { color: C.orangeLight, fontFamily: F.semi, fontSize: 13, lineHeight: 20 },

  loadingCard: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 36,
    borderRadius: 24,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
  },
  loadingText: { color: C.muted, fontFamily: F.med, fontSize: 13, lineHeight: 20 },

  /* job card shared actions */
  actions: { marginTop: 18, gap: 8 },
  btnRow: { flexDirection: 'row', gap: 10 },
  btn: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  btnText: { fontFamily: F.bold, fontSize: 14, lineHeight: 22 },
  textLink: { alignSelf: 'center', minHeight: 36, justifyContent: 'center', paddingHorizontal: 12 },
  textLinkText: { color: C.muted, fontFamily: F.semi, fontSize: 13, lineHeight: 20 },

  /* empty */
  empty: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 24,
    gap: 6,
    borderRadius: 24,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: C.line,
  },
  emptyTitle: { color: C.text, fontFamily: F.semi, fontSize: 16, lineHeight: 24, marginTop: 8 },
  emptyText: { color: C.muted, fontFamily: F.reg, fontSize: 13, lineHeight: 21, textAlign: 'center' },
  emptyBtn: {
    marginTop: 12,
    minHeight: 40,
    paddingHorizontal: 20,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  emptyBtnText: { color: C.orangeLight, fontFamily: F.semi, fontSize: 13, lineHeight: 20 },

  /* details sheet */
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.65)' },
  sheet: {
    maxHeight: '86%',
    backgroundColor: C.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: C.line,
  },
  handleZone: { alignItems: 'center', paddingTop: 10, paddingBottom: 12 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: C.line },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 22,
    paddingBottom: 12,
  },
  sheetHeadText: { flex: 1 },
  sheetTitle: { color: C.text, fontFamily: F.bold, fontSize: 20, lineHeight: 30, letterSpacing: -0.3 },
  sheetSub: { color: C.muted, fontFamily: F.reg, fontSize: 13, lineHeight: 20 },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.line,
  },
  sheetScroll: { flexShrink: 1 },
  sheetBody: { paddingHorizontal: 22, paddingBottom: 36 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  detailRowLine: { borderBottomWidth: 1, borderBottomColor: C.line },
  detailText: { flex: 1, gap: 2 },
  detailLabel: { color: C.muted, fontFamily: F.med, fontSize: 12, lineHeight: 18 },
  detailValue: { color: C.text, fontFamily: F.semi, fontSize: 14, lineHeight: 22 },
  callChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.successSoft,
    borderWidth: 1,
    borderColor: C.successBorder,
  },
  callChipText: { color: C.success, fontFamily: F.semi, fontSize: 12, lineHeight: 18 },

  /* OTP */
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(0,0,0,0.75)',
  },
  otpCard: {
    width: '100%',
    maxWidth: 400,
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 24,
    alignItems: 'center',
    borderRadius: 28,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
  },
  otpClose: { position: 'absolute', top: 14, right: 14 },
  otpIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
  },
  otpHeading: { color: C.text, fontFamily: F.bold, fontSize: 22, lineHeight: 32, marginTop: 16 },
  otpDesc: {
    color: C.muted,
    fontFamily: F.reg,
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 24,
  },
  otpBoxes: { flexDirection: 'row', gap: 10 },
  otpBox: {
    width: 54,
    height: 62,
    borderRadius: 16,
    backgroundColor: C.raised,
    borderWidth: 1.5,
    borderColor: C.line,
  },
  otpCellText: {
    paddingVertical: 0,
    textAlign: 'center',
    color: C.text,
    fontFamily: F.black,
    fontSize: 26,
  },
  otpBoxActive: { borderColor: C.orange },
  otpBoxError: { borderColor: C.danger },
  otpError: {
    color: C.danger,
    fontFamily: F.med,
    fontSize: 12,
    lineHeight: 18,
    minHeight: 18,
    marginVertical: 14,
    textAlign: 'center',
  },
  otpActions: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },

  /* completed popup */
  doneOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0,0,0,0.78)',
  },
  doneCard: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 36,
    paddingBottom: 24,
    borderRadius: 28,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.successBorder,
  },
  doneIconZone: { width: 110, height: 110, alignItems: 'center', justifyContent: 'center' },
  doneRing: {
    position: 'absolute',
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 3,
    borderColor: C.success,
  },
  doneParticle: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  doneCircle: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.success,
  },
  doneTitle: { color: C.text, fontFamily: F.bold, fontSize: 24, lineHeight: 34, marginTop: 20 },
  doneService: { color: C.muted, fontFamily: F.med, fontSize: 13, lineHeight: 20, marginTop: 2 },
  doneEarn: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingVertical: 14,
    marginVertical: 20,
    borderRadius: 18,
    backgroundColor: C.successSoft,
    borderWidth: 1,
    borderColor: C.successBorder,
  },
  doneEarnLabel: { color: C.muted, fontFamily: F.med, fontSize: 12, lineHeight: 18 },
  doneEarnValue: { color: C.success, fontFamily: F.black, fontSize: 32, lineHeight: 44, letterSpacing: -0.5 },

  /* toast */
  toastWrap: { position: 'absolute', left: 20, right: 20, bottom: 28, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: '100%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 24,
    borderWidth: 1,
    backgroundColor: C.raised,
  },
  toastText: { flexShrink: 1, color: C.text, fontFamily: F.semi, fontSize: 13, lineHeight: 20 },
});