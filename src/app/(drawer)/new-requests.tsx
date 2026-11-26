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
import type { ComponentProps, ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  DeviceEventEmitter,
  Easing,
  FlatList,
  Modal,
  PanResponder,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native';
import { useAvailability } from '../../context/availability';
import { addAcceptedJob } from '../../lib/acceptedJobs';

/* ====================== CONFIG ====================== */

// local server (set EXPO_PUBLIC_API_URL in .env to override)
import { API_URL } from '../../../constants/server';
const TOKEN_KEY = 'technicianToken';
const TECH_KEY = 'technician';
const CACHE_KEY = 'newRequestsCache';
const POLL_MS = 10000;
const TIMEOUT_MS = 15000;

const F = {
  reg: 'Poppins_400Regular',
  med: 'Poppins_500Medium',
  semi: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
  black: 'Poppins_800ExtraBold',
};

/* ---------- design tokens ---------- */

const C = {
  bg: '#0a0a0d',
  card: '#121217',
  raised: '#17171e',
  border: '#23232b',
  hairline: '#1c1c24',
  text: '#f5f5f7',
  muted: '#8b8b97',
  orange: '#ff7a00',
  orangeLight: '#ff9a42',
  orangeSoft: 'rgba(255,122,0,0.10)',
  orangeBorder: 'rgba(255,122,0,0.25)',
  success: '#4ade80',
  successSoft: 'rgba(74,222,128,0.10)',
  successBorder: 'rgba(74,222,128,0.25)',
  amber: '#fbbf24',
  amberSoft: 'rgba(251,191,36,0.10)',
  amberBorder: 'rgba(251,191,36,0.25)',
  danger: '#ff7a7a',
  dangerSoft: 'rgba(255,122,122,0.10)',
  dangerBorder: 'rgba(255,122,122,0.25)',
  greySoft: 'rgba(255,255,255,0.05)',
  dark: '#0a0a0d',
};

// radii by hierarchy
const R = { hero: 28, sheet: 28, card: 22, group: 20, tile: 14, tileLg: 15, btn: 14, seg: 14, pill: 999 };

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

const SERVICE_ICON: Record<string, IconName> = {
  electrician: 'flash',
  plumber: 'water',
  painter: 'color-palette',
  carpenter: 'hammer',
  'ac repair': 'snow',
  'appliance repair': 'construct',
  cleaner: 'sparkles',
  mechanic: 'build',
  'pest control': 'bug',
  'cctv repair': 'videocam',
  'lock repair': 'lock-closed',
  housemaid: 'home',
};

const key = (service: string) => (service || '').trim().toLowerCase();
const earningFor = (service: string) => TECHNICIAN_EARNINGS[key(service)] ?? 0;
const iconFor = (service: string): IconName => SERVICE_ICON[key(service)] ?? 'construct';

// "ac repair" -> "AC repair", "plumber" -> "Plumber"
const serviceLabel = (service: string) => {
  const t = (service || 'Service').trim().toLowerCase();
  const sentence = t.charAt(0).toUpperCase() + t.slice(1);
  return sentence.replace(/^Ac\b/, 'AC').replace(/^Cctv\b/, 'CCTV');
};

// Indian digit grouping: 123456 -> 1,23,456 (no Intl dependency)
const inr = (n: number) => {
  const s = String(Math.round(n));
  if (s.length <= 3) return s;
  const last = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last}`;
};

const fmtKm = (d: number) => (d < 0.1 ? '< 0.1 km' : `${Math.round(d * 10) / 10} km`);

// "2026-10-04" -> "Sun, 4 Oct" (falls back to the raw value)
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (d?: string) => {
  if (!d) return '-';
  const t = new Date(`${d}T00:00:00`);
  if (isNaN(t.getTime())) return d;
  return `${DAYS[t.getDay()]}, ${t.getDate()} ${MONTHS[t.getMonth()]}`;
};

// "13:08" -> "1:08 PM" (falls back to the raw value)
const fmtTime = (t?: string) => {
  const m = (t || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return t || '-';
  const h = parseInt(m[1], 10);
  if (h > 23) return t || '-';
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
};

type Request = {
  id: string;
  service: string;
  issue: string;
  bookingDate: string;
  bookingTime: string;
  city: string;
  distance?: number | null;
  location?: string;
  customerName?: string;
  customerPhone?: string;
  state?: string;
  pincode?: string;
  latitude?: number | string;
  longitude?: number | string;
};

type SortKey = 'nearest' | 'earning' | 'soonest';

const SORTS: { id: SortKey; label: string }[] = [
  { id: 'nearest', label: 'Nearest' },
  { id: 'earning', label: 'Top earning' },
  { id: 'soonest', label: 'Soonest' },
];

// best-effort parse of "2026-10-04" + "01:08" for the "Soonest" sort
function whenOf(r: Request): number {
  if (!r.bookingDate) return Infinity;
  const m = (r.bookingTime || '').match(/^(\d{1,2}):(\d{2})/);
  const time = m ? `${m[1].padStart(2, '0')}:${m[2]}` : '00:00';
  const t = Date.parse(`${r.bookingDate}T${time}`);
  return isNaN(t) ? Infinity : t;
}

// green <= 2 km, orange <= 5 km, grey beyond
const distanceTone = (d?: number | null) => {
  if (d === undefined || d === null) return { fg: C.orangeLight, bg: C.orangeSoft, bd: C.orangeBorder };
  if (d <= 2) return { fg: C.success, bg: C.successSoft, bd: C.successBorder };
  if (d <= 5) return { fg: C.orangeLight, bg: C.orangeSoft, bd: C.orangeBorder };
  return { fg: C.muted, bg: C.greySoft, bd: C.border };
};

/* ====================== SCREEN ====================== */

export default function NewRequests() {
  const router = useRouter();
  const { online } = useAvailability();

  const [fontsLoaded] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
  });

  const [auth, setAuth] = useState<{ token: string; techId: string } | null>(null);
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // id of the request that was just accepted (drives the "Accepted" button state)
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, setLastUpdated] = useState<number | null>(null);

  const [filter, setFilter] = useState('All');
  const [sort, setSort] = useState<SortKey>('nearest');
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const knownIds = useRef<Set<string> | null>(null);

  // the request currently being loaded, so polls never pile up
  const inFlight = useRef<Promise<void> | null>(null);
  // accepted jobs are hidden, even if an older response still contains them
  const acceptedIds = useRef<Set<string>>(new Set());

  // details bottom sheet
  const [sheet, setSheet] = useState<Request | null>(null);

  // staggered fade-in plays for the first batch only
  const introActive = useRef(true);

  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  };

  // clear timers when the screen unmounts
  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (navTimer.current) clearTimeout(navTimer.current);
    };
  }, []);

  /* ---------- auth + saved list ---------- */
  useEffect(() => {
    (async () => {
      const [token, techRaw] = await Promise.all([
        AsyncStorage.getItem(TOKEN_KEY),
        AsyncStorage.getItem(TECH_KEY),
      ]);
      if (!token || !techRaw) {
        router.replace('/login' as any);
        return;
      }
      const tech = JSON.parse(techRaw);

      // show the last saved list right away (read before the first server call)
      try {
        const cached = await AsyncStorage.getItem(`${CACHE_KEY}:${tech.id}`);
        const list = cached ? JSON.parse(cached) : [];
        if (Array.isArray(list) && list.length) {
          setRequests(list);
          setLoading(false);
        }
      } catch {}

      setAuth({ token, techId: tech.id });
    })();
  }, []);

  const call = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const res = await fetch(`${API_URL}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth?.token}`,
          ...(init.headers || {}),
        },
      });
      let data: any = {};
      try {
        data = await res.json();
      } catch {}
      return { res, data };
    },
    [auth],
  );

  /* ---------- loader ---------- */
  const loadRequests = useCallback((): Promise<void> => {
    if (!auth || !online) return Promise.resolve();
    // reuse the running request instead of starting another one
    if (inFlight.current) return inFlight.current;

    const run = async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      try {
        const { res, data } = await call(`/technician/new-requests/${auth.techId}`, {
          signal: ctrl.signal,
        });
        if (!res.ok || !data.success) throw new Error(data.message || 'Unable to load requests');

        const list: Request[] = ((data.requests || []) as Request[]).filter(
          (r) => !acceptedIds.current.has(r.id),
        );

        // detect brand-new requests since the last poll
        const ids = list.map((r) => r.id);
        if (knownIds.current === null) {
          knownIds.current = new Set(ids);
        } else {
          const fresh = ids.filter((id) => !knownIds.current!.has(id));
          if (fresh.length) {
            fresh.forEach((id) => knownIds.current!.add(id));
            setNewIds((prev) => new Set([...prev, ...fresh]));
            Vibration.vibrate(180);
            showToast(`${fresh.length} new request${fresh.length > 1 ? 's' : ''} nearby`);
          }
        }

        setRequests(list);
        setError(null);
        setLastUpdated(Date.now());
        AsyncStorage.setItem(`${CACHE_KEY}:${auth.techId}`, JSON.stringify(list)).catch(() => {});
      } catch (e: any) {
        console.log('new requests error', e);
        setError(
          ctrl.signal.aborted
            ? 'The server is taking too long. Tap Retry.'
            : e?.message || 'Unable to connect to the server.',
        );
      } finally {
        clearTimeout(timer);
        inFlight.current = null;
        setLoading(false);
      }
    };

    inFlight.current = run();
    return inFlight.current;
  }, [auth, online, call]);

  // load on focus + poll every 10s only while this screen is visible
  useFocusEffect(
    useCallback(() => {
      if (!auth || !online) return;
      loadRequests();
      const id = setInterval(loadRequests, POLL_MS);
      return () => clearInterval(id);
    }, [auth, online, loadRequests]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadRequests();
    setRefreshing(false);
  };

  // always start at the top: reset the scroll when the screen is opened and when it is left
  const listRef = useRef<FlatList<Request>>(null);
  useFocusEffect(
    useCallback(() => {
      const toTop = () => listRef.current?.scrollToOffset({ offset: 0, animated: false });
      toTop();
      return toTop;
    }, []),
  );

  // stop the intro stagger shortly after the first batch appears
  const hasRequests = requests.length > 0;
  useEffect(() => {
    if (!hasRequests || !introActive.current) return;
    const t = setTimeout(() => {
      introActive.current = false;
    }, 1200);
    return () => clearTimeout(t);
  }, [hasRequests]);

  /* ---------- accept (instant feedback, confirmed in the background) ---------- */
  const acceptJob = (request: Request) => {
    if (!auth || busyId) return;
    if (!online) return showToast('You must be Available to accept a job.', 'error');

    // instant feedback: button turns green ("Accepted"), phone buzzes, toast shows
    setBusyId(request.id);
    acceptedIds.current.add(request.id);
    setSheet(null); // close the sheet so the toast isn't hidden behind the Modal
    Vibration.vibrate([0, 60, 40, 60]);
    showToast(`${serviceLabel(request.service)} job accepted! Added to your dashboard.`);

    addAcceptedJob({
      ...request,
      id: request.id,
      status: 'Assigned',
      technicianId: auth.techId,
    });

    // let the user see the "Accepted" state + toast, then move on
    if (navTimer.current) clearTimeout(navTimer.current);
    navTimer.current = setTimeout(() => {
      setRequests((prev) => prev.filter((r) => r.id !== request.id));
      setBusyId(null);
      router.navigate('/dashboard' as any);
    }, 900);

    // if the server rejects it, allow the request to show again
    const failed = (title: string, message: string) => {
      acceptedIds.current.delete(request.id);
      DeviceEventEmitter.emit('job-accept-failed', request.id);
      Alert.alert(title, message);
      loadRequests();
    };

    // confirm with the server in the background (starts immediately)
    (async () => {
      try {
        const { res, data } = await call(`/technician/accept/${request.id}`, { method: 'PUT' });
        if (res.ok && data.success) return;

        failed(
          res.status === 409 ? 'Already taken' : 'Could not accept',
          data.message ||
            (res.status === 409
              ? 'Another technician already accepted this request.'
              : 'Unable to accept this service request.'),
        );
      } catch {
        failed('Could not accept', 'Unable to connect to the server.');
      }
    })();
  };

  /* ---------- derived list ---------- */
  const services = useMemo(
    () => ['All', ...Array.from(new Set(requests.map((r) => r.service).filter(Boolean)))],
    [requests],
  );
  const activeFilter = services.includes(filter) ? filter : 'All';

  const visible = useMemo(() => {
    const list = requests.filter((r) => activeFilter === 'All' || r.service === activeFilter);
    const sorted = [...list];
    if (sort === 'nearest') sorted.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
    if (sort === 'earning') sorted.sort((a, b) => earningFor(b.service) - earningFor(a.service));
    if (sort === 'soonest') sorted.sort((a, b) => whenOf(a) - whenOf(b));
    return sorted;
  }, [requests, activeFilter, sort]);

  const potential = useMemo(
    () => visible.reduce((sum, r) => sum + earningFor(r.service), 0),
    [visible],
  );

  const nearest = useMemo(() => {
    const ds = visible
      .filter((r) => r.distance !== undefined && r.distance !== null)
      .map((r) => Number(r.distance))
      .filter((n) => Number.isFinite(n));
    return ds.length ? Math.min(...ds) : null;
  }, [visible]);

  const best = useMemo(
    () => visible.reduce((m, r) => Math.max(m, earningFor(r.service)), 0),
    [visible],
  );

  /* ---------- loading ---------- */
  if (!fontsLoaded || !auth) {
    return (
      <View style={[s.screen, s.center]}>
        <ActivityIndicator color={C.orange} />
      </View>
    );
  }

  /* ---------- header ---------- */
  const header = (
    <View style={s.header}>
      {/* non-blocking error banner */}
      {error && online ? (
        <View style={s.errorBanner}>
          <Ionicons name="alert-circle" size={18} color={C.amber} />
          <Text style={s.errorText} numberOfLines={2}>
            {error}
          </Text>
          <Pressable onPress={onRefresh} hitSlop={8} style={s.retryBtn}>
            <Text style={s.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      {online && !loading && requests.length > 0 ? (
        <>
          <HeroCard
            potential={potential}
            count={visible.length}
            nearest={nearest}
            best={best}
          />

          {/* service filters */}
          {services.length > 2 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={s.chipScroll}
              contentContainerStyle={s.chipScrollContent}
            >
              {services.map((sv) => {
                const on = sv === activeFilter;
                return (
                  <Pressable
                    key={sv}
                    onPress={() => setFilter(sv)}
                    style={[s.chip, on && s.chipActive]}
                  >
                    {sv !== 'All' ? (
                      <Ionicons name={iconFor(sv)} size={15} color={on ? C.dark : C.muted} />
                    ) : null}
                    <Text style={[s.chipText, on && s.chipTextActive]}>
                      {sv === 'All' ? 'All services' : serviceLabel(sv)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {/* sort segmented control */}
          <View style={s.segment}>
            {SORTS.map((o) => {
              const on = o.id === sort;
              return (
                <Pressable
                  key={o.id}
                  onPress={() => setSort(o.id)}
                  style={[s.segItem, on && s.segItemActive]}
                >
                  <Text style={[s.segText, on && s.segTextActive]} numberOfLines={1}>
                    {o.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );

  /* ---------- empty / skeleton ---------- */
  const empty = !online ? (
    <EmptyState
      icon="cloud-offline-outline"
      title="You’re offline"
      text="Switch on Availability from the menu to start receiving nearby requests."
      action="Open dashboard"
      onAction={() => router.navigate('/dashboard' as any)}
    />
  ) : loading ? (
    <View style={s.skeletonList}>
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
    </View>
  ) : requests.length === 0 ? (
    <EmptyState
      icon="radio-outline"
      title="No requests right now"
      text="New jobs show up here automatically. You can also pull down to refresh."
      action="Refresh now"
      onAction={onRefresh}
    />
  ) : (
    <EmptyState
      icon="search-outline"
      title="No matches"
      text="No requests match this filter. Try another service."
      action="Show all services"
      onAction={() => setFilter('All')}
    />
  );

  return (
    <View style={s.screen}>
      <FlatList
        ref={listRef}
        data={online && !loading ? visible : []}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.orange} />
        }
        renderItem={({ item, index }) => (
          <FadeIn index={index} animate={introActive.current}>
            <RequestCard
              r={item}
              isNew={newIds.has(item.id)}
              busy={busyId === item.id}
              disabled={!!busyId && busyId !== item.id}
              onOpen={() => setSheet(item)}
              onAccept={() => acceptJob(item)}
            />
          </FadeIn>
        )}
      />

      {/* details bottom sheet */}
      {sheet ? (
        <RequestSheet
          request={sheet}
          busy={busyId === sheet.id}
          disabled={!!busyId && busyId !== sheet.id}
          onClose={() => setSheet(null)}
          onAccept={() => acceptJob(sheet)}
        />
      ) : null}

      {/* toast */}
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

const Separator = () => <View style={{ height: 14 }} />;

/* ---------- hero summary ---------- */

function HeroCard({
  potential,
  count,
  nearest,
  best,
}: {
  potential: number;
  count: number;
  nearest: number | null;
  best: number;
}) {
  return (
    <View style={s.hero}>
      {/* single half-clipped glow, partly outside the card */}
      <View pointerEvents="none" style={s.heroGlow} />
      {/* soft light edge along the top */}
      <View pointerEvents="none" style={s.heroEdge} />

      <View style={s.heroTop}>
        {/* heading with the amount centred directly beneath it */}
        <View style={s.heroHeadCol}>
          <View style={s.heroHeadRow}>
            <IconTile icon="wallet-outline" tone="orange" size={36} />
            <Text style={s.heroLabel} numberOfLines={1}>
              Potential earnings
            </Text>
          </View>
          <Text style={s.heroValue} numberOfLines={1}>
            <Text style={s.heroCurrency}>₹</Text>
            {inr(potential)}
          </Text>
        </View>
        {/* open requests as a compact pill */}
        <View style={s.heroPill}>
          <Text style={s.heroPillCount}>{count}</Text>
          <Text style={s.heroPillText}>open</Text>
        </View>
      </View>

      {/* inset panel, same cell style as the request cards */}
      <View style={s.heroPanel}>
        <InfoCell
          icon="navigate"
          label="Nearest job"
          value={nearest !== null ? fmtKm(nearest) : '-'}
          center
        />
        <InfoCell
          icon="trending-up"
          label="Best payout"
          value={`₹${inr(best)}`}
          divider
          center
        />
      </View>
    </View>
  );
}

/* ---------- request card ---------- */

function RequestCard({
  r,
  isNew,
  busy,
  disabled,
  onOpen,
  onAccept,
}: {
  r: Request;
  isNew: boolean;
  busy: boolean;
  disabled: boolean;
  onOpen: () => void;
  onAccept: () => void;
}) {
  const hasDistance = r.distance !== undefined && r.distance !== null;
  const tone = distanceTone(r.distance);

  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [s.card, isNew && s.cardNew, pressed && { opacity: 0.92 }]}
    >
      {/* top row: icon, problem, service */}
      <View style={s.cardTop}>
        <IconTile icon={iconFor(r.service)} tone="orange" size={48} radius={R.tileLg} iconSize={22} />
        <View style={s.cardTitleCol}>
          <Text style={s.cardTitle} numberOfLines={2}>
            {r.issue || 'Service request'}
          </Text>
          <View style={s.cardSubRow}>
            <Text style={s.cardService} numberOfLines={1}>
              {serviceLabel(r.service)}
            </Text>
            {isNew ? (
              <View style={s.newPill}>
                <View style={s.newDot} />
                <Text style={s.newPillText}>New</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* schedule strip: date, time, location */}
      <View style={s.infoStrip}>
        <InfoCell icon="calendar" label="Date" value={fmtDate(r.bookingDate)} />
        <InfoCell icon="time" label="Time" value={fmtTime(r.bookingTime)} divider />
        <InfoCell
          icon="location"
          label="Location"
          value={r.city || '-'}
          sub={hasDistance ? `${fmtKm(Number(r.distance))} away` : 'Nearby'}
          subColor={tone.fg}
          divider
          wide
        />
      </View>

      {/* footer */}
      <View style={s.cardFooter}>
        <View style={s.earnCol}>
          <Text style={s.earnLabel}>You earn</Text>
          <Text style={s.earnValue}>₹{inr(earningFor(r.service))}</Text>
        </View>

        <AcceptButton busy={busy} disabled={disabled} onPress={onAccept} style={s.acceptBtnCard} />
      </View>
    </Pressable>
  );
}

function AcceptButton({
  busy,
  disabled,
  onPress,
  style,
}: {
  busy: boolean; // true = just accepted
  disabled: boolean;
  onPress: () => void;
  style?: any;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      style={(state: any) => [
        s.acceptBtn,
        style,
        state.hovered && s.acceptBtnHover, // web hover
        state.pressed && s.acceptBtnPressed, // touch press
        busy && s.acceptBtnDone,
        disabled && { opacity: 0.55 },
      ]}
    >
      <Ionicons name="checkmark-circle" size={18} color={C.dark} />
      <Text style={s.acceptText}>{busy ? 'Accepted' : 'Accept job'}</Text>
    </Pressable>
  );
}

// one cell of the schedule strip: tinted icon + label, value below, optional sub line
function InfoCell({
  icon,
  label,
  value,
  sub,
  subColor,
  divider,
  wide,
  center,
}: {
  icon: IconName;
  label: string;
  value: string;
  sub?: string;
  subColor?: string;
  divider?: boolean;
  wide?: boolean;
  center?: boolean;
}) {
  return (
    <View
      style={[
        s.infoCell,
        wide && s.infoCellWide,
        divider && s.infoCellDivider,
        center && s.infoCellCenter,
      ]}
    >
      <View style={[s.infoHead, center && s.infoHeadCenter]}>
        <View style={s.infoIcon}>
          <Ionicons name={icon} size={13} color={C.orange} />
        </View>
        <Text style={s.infoLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text style={[s.infoValue, center && s.infoTextCenter]} numberOfLines={1}>
        {value}
      </Text>
      {sub ? (
        <Text style={[s.infoSub, { color: subColor || C.muted }]} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

/* ---------- bottom sheet ---------- */

function RequestSheet({
  request: r,
  busy,
  disabled,
  onClose,
  onAccept,
}: {
  request: Request;
  busy: boolean;
  disabled: boolean;
  onClose: () => void;
  onAccept: () => void;
}) {
  const { height } = useWindowDimensions();
  const y = useRef(new Animated.Value(height)).current;

  // slide up on mount
  useEffect(() => {
    Animated.timing(y, {
      toValue: 0,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, []);

  // slide down, then unmount
  const close = () => {
    Animated.timing(y, {
      toValue: height,
      duration: 220,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) onClose();
    });
  };

  // drag the handle down to dismiss
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) y.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 100 || g.vy > 0.8) {
          close();
        } else {
          Animated.spring(y, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
        }
      },
    }),
  ).current;

  const backdropOpacity = y.interpolate({
    inputRange: [0, height],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  const area = [r.city, r.state, r.pincode].filter(Boolean).join(', ');
  const when = [r.bookingDate, r.bookingTime].filter(Boolean).join(' at ');
  const hasDistance = r.distance !== undefined && r.distance !== null;

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={close}>
      <View style={s.sheetRoot}>
        {/* tap outside to close */}
        <Animated.View style={[s.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        </Animated.View>

        <Animated.View style={[s.sheet, { transform: [{ translateY: y }] }]}>
          {/* drag handle */}
          <View {...pan.panHandlers} style={s.handleZone}>
            <View style={s.handle} />
          </View>

          {/* header */}
          <View style={s.sheetHeader}>
            <IconTile icon={iconFor(r.service)} tone="orange" size={48} radius={R.tileLg} iconSize={22} />
            <View style={{ flex: 1 }}>
              <Text style={s.sheetTitle}>{serviceLabel(r.service)}</Text>
              <Text style={s.sheetSub}>Request details</Text>
            </View>
            <Pressable
              onPress={close}
              hitSlop={8}
              accessibilityLabel="Close details"
              style={({ pressed }) => [s.sheetClose, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="close" size={20} color={C.text} />
            </Pressable>
          </View>

          {/* grouped details */}
          <ScrollView
            style={s.sheetScroll}
            contentContainerStyle={{ paddingBottom: 8 }}
            showsVerticalScrollIndicator={false}
          >
            <View style={s.group}>
              <DetailRow icon="business-outline" label="Customer area" value={area || '-'} />
              <DetailRow icon="location-outline" label="Full address" value={r.location || '-'} />
              <DetailRow icon="calendar-outline" label="Date and time" value={when || '-'} />
              <DetailRow
                icon="navigate-outline"
                label="Distance"
                value={hasDistance ? `${fmtKm(Number(r.distance))} away` : 'Nearby'}
              />
              <DetailRow
                icon="chatbubble-ellipses-outline"
                label="Issue"
                value={r.issue || 'Service request'}
                last
              />
            </View>
          </ScrollView>

          {/* pinned footer */}
          <View style={s.sheetFooter}>
            <View style={s.earnCol}>
              <Text style={s.earnLabel}>You earn</Text>
              <Text style={s.earnValue}>₹{inr(earningFor(r.service))}</Text>
            </View>
            <AcceptButton busy={busy} disabled={disabled} onPress={onAccept} style={s.acceptBtnSheet} />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function DetailRow({
  icon,
  label,
  value,
  last,
}: {
  icon: IconName;
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <View style={[s.detailRow, !last && s.detailRowDivider]}>
      <IconTile icon={icon} tone="neutral" size={40} />
      <View style={{ flex: 1 }}>
        <Text style={s.detailLabel}>{label}</Text>
        <Text style={s.detailValue}>{value}</Text>
      </View>
    </View>
  );
}

/* ---------- shared bits ---------- */

function IconTile({
  icon,
  tone,
  size = 40,
  radius = R.tile,
  iconSize,
}: {
  icon: IconName;
  tone: 'orange' | 'green' | 'neutral';
  size?: number;
  radius?: number;
  iconSize?: number;
}) {
  const t =
    tone === 'orange'
      ? { bg: C.orangeSoft, bd: C.orangeBorder, fg: C.orange }
      : tone === 'green'
      ? { bg: C.successSoft, bd: C.successBorder, fg: C.success }
      : { bg: C.raised, bd: C.border, fg: C.muted };
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: t.bg,
        borderWidth: 1,
        borderColor: t.bd,
      }}
    >
      <Ionicons name={icon} size={iconSize ?? Math.round(size * 0.46)} color={t.fg} />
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
    <View style={s.emptyBox}>
      <IconTile icon={icon} tone="orange" size={64} radius={20} iconSize={28} />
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

/* ---------- animated helpers ---------- */

// staggered entrance, only while `animate` is true (first load)
function FadeIn({
  index,
  animate,
  children,
}: {
  index: number;
  animate: boolean;
  children: ReactNode;
}) {
  const v = useRef(new Animated.Value(animate ? 0 : 1)).current;
  useEffect(() => {
    if (!animate) return;
    Animated.timing(v, {
      toValue: 1,
      duration: 380,
      delay: Math.min(index, 6) * 70,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, []);
  return (
    <Animated.View
      style={{
        opacity: v,
        transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

// skeleton shaped like the new request card
function SkeletonCard() {
  const a = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 0.85, duration: 700, useNativeDriver: true }),
        Animated.timing(a, { toValue: 0.35, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a]);

  const block = (w: number | string, h: number, r = 8) => (
    <Animated.View
      style={{ width: w as any, height: h, borderRadius: r, backgroundColor: C.raised, opacity: a }}
    />
  );

  return (
    <View style={[s.card, { gap: 14 }]}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        {block(48, 48, R.tileLg)}
        <View style={{ flex: 1, gap: 8 }}>
          {block('85%', 14)}
          {block('40%', 11)}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {block(70, 24, R.pill)}
        {block(80, 14)}
        {block(50, 14)}
      </View>
      <View style={s.skeletonFooter}>
        {block(80, 32)}
        {block(128, 48, R.btn)}
      </View>
    </View>
  );
}

/* ======================== STYLES ======================== */

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: 18, paddingTop: 24, paddingBottom: 56 },

  /* header */
  header: { gap: 16, marginBottom: 18 },

  /* error banner */
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 8,
    minHeight: 48,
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
    borderRadius: R.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.border,
  },
  retryText: { color: C.text, fontFamily: F.semi, fontSize: 12 },

  /* hero summary */
  hero: {
    overflow: 'hidden',
    padding: 20,
    borderRadius: R.hero,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  heroGlow: {
    position: 'absolute',
    top: -90,
    right: -80,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(255,122,0,0.09)',
  },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  heroHeadCol: { flexShrink: 1, alignItems: 'center' },
  heroHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroLabel: { flexShrink: 1, color: C.muted, fontFamily: F.med, fontSize: 13 },
  heroPill: {
    minWidth: 60,
    paddingHorizontal: 14,
    paddingVertical: 8,
    transform: [{ translateY: -8 }],
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  heroPillCount: {
    color: C.orangeLight,
    fontFamily: F.black,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.5,
  },
  heroPillText: { color: C.orangeLight, fontFamily: F.med, fontSize: 12, lineHeight: 16 },
  heroValue: {
    color: C.text,
    fontFamily: F.black,
    fontSize: 40,
    letterSpacing: -1,
    lineHeight: 52,
    marginTop: 0,
    textAlign: 'center',
  },
  heroEdge: {
    position: 'absolute',
    top: 0,
    left: 28,
    right: 28,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  heroCurrency: { color: C.orangeLight, fontFamily: F.bold, fontSize: 24, letterSpacing: 0 },
  heroPanel: {
    flexDirection: 'row',
    marginTop: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: C.hairline,
  },

  /* filters + sort */
  chipScroll: { flexGrow: 0, marginHorizontal: -18 },
  chipScrollContent: { paddingHorizontal: 18, gap: 8 },
  chip: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    borderRadius: R.pill,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
  },
  chipActive: { backgroundColor: C.orange, borderColor: C.orange },
  chipText: { color: C.muted, fontFamily: F.med, fontSize: 13 },
  chipTextActive: { color: C.dark, fontFamily: F.semi },

  segment: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: R.seg + 4,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
  },
  segItem: {
    flex: 1,
    height: 44,
    borderRadius: R.seg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  segItemActive: { backgroundColor: C.raised, borderWidth: 1, borderColor: C.border },
  segText: { color: C.muted, fontFamily: F.med, fontSize: 13 },
  segTextActive: { color: C.text, fontFamily: F.semi },

  /* request card */
  card: {
    padding: 16,
    borderRadius: R.card,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
  },
  cardNew: { borderColor: C.orangeBorder },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitleCol: { flex: 1, gap: 4 },
  cardTitle: {
    color: C.text,
    fontFamily: F.bold,
    fontSize: 16,
    lineHeight: 23,
    letterSpacing: -0.2,
  },
  cardSubRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardService: { flexShrink: 1, color: C.muted, fontFamily: F.med, fontSize: 12 },

  newPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    height: 20,
    borderRadius: R.pill,
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  newDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.orange },
  newPillText: { color: C.orangeLight, fontFamily: F.semi, fontSize: 10 },

  infoStrip: {
    flexDirection: 'row',
    marginTop: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.hairline,
  },
  infoCell: { flex: 1, gap: 5 },
  infoCellWide: { flex: 1.25 },
  infoCellDivider: {
    marginLeft: 12,
    paddingLeft: 12,
    borderLeftWidth: 1,
    borderLeftColor: C.border,
  },
  infoCellCenter: { alignItems: 'center' },
  infoHeadCenter: { justifyContent: 'center' },
  infoTextCenter: { textAlign: 'center', alignSelf: 'stretch' },
  infoHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  infoIcon: {
    width: 22,
    height: 22,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  infoLabel: { flexShrink: 1, color: C.muted, fontFamily: F.med, fontSize: 11 },
  infoValue: { color: C.text, fontFamily: F.semi, fontSize: 13, lineHeight: 19 },
  infoSub: { fontFamily: F.med, fontSize: 11, marginTop: -2 },
  distancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    height: 24,
    borderRadius: R.pill,
    borderWidth: 1,
  },
  distanceText: { fontFamily: F.semi, fontSize: 11 },

  cardFooter: {
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: C.hairline,
  },
  earnCol: { justifyContent: 'center' },
  earnLabel: { color: C.muted, fontFamily: F.med, fontSize: 12 },
  earnValue: { color: C.success, fontFamily: F.black, fontSize: 26, letterSpacing: -0.5, lineHeight: 34 },

  acceptBtn: {
    minHeight: 48,
    minWidth: 130,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 20,
    borderRadius: R.btn,
    backgroundColor: C.orange,
  },
  acceptBtnHover: { backgroundColor: C.orangeLight },
  acceptBtnPressed: { backgroundColor: C.orangeLight, transform: [{ scale: 0.96 }] },
  acceptBtnDone: { backgroundColor: C.success },
  acceptBtnCard: { alignSelf: 'stretch' },
  acceptBtnSheet: { flex: 1, minHeight: 52 },
  acceptText: { color: C.dark, fontFamily: F.bold, fontSize: 14 },

  /* bottom sheet */
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.65)' },
  sheet: {
    maxHeight: '88%',
    backgroundColor: C.card,
    borderTopLeftRadius: R.sheet,
    borderTopRightRadius: R.sheet,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: C.border,
  },
  handleZone: { alignItems: 'center', paddingTop: 10, paddingBottom: 14 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: C.border },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  sheetClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.border,
  },
  sheetTitle: { color: C.text, fontFamily: F.bold, fontSize: 18, lineHeight: 26 },
  sheetSub: { color: C.muted, fontFamily: F.reg, fontSize: 12 },
  sheetScroll: { flexShrink: 1, paddingHorizontal: 20 },
  group: {
    borderRadius: R.group,
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 14,
  },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  detailRowDivider: { borderBottomWidth: 1, borderBottomColor: C.hairline },
  detailLabel: { color: C.muted, fontFamily: F.med, fontSize: 12 },
  detailValue: { color: C.text, fontFamily: F.semi, fontSize: 14, lineHeight: 21, marginTop: 1 },
  sheetFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderTopColor: C.hairline,
    backgroundColor: C.card,
  },

  /* empty + skeleton */
  skeletonList: { gap: 14 },
  skeletonFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: C.hairline,
  },
  emptyBox: {
    alignItems: 'center',
    padding: 28,
    borderRadius: R.card + 4,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.card,
  },
  emptyTitle: { color: C.text, fontFamily: F.bold, fontSize: 17, marginTop: 16, marginBottom: 6 },
  emptyText: {
    color: C.muted,
    fontFamily: F.reg,
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
  },
  emptyBtn: {
    marginTop: 18,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: R.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  emptyBtnText: { color: C.orangeLight, fontFamily: F.semi, fontSize: 13 },

  /* toast */
  toastWrap: {
    position: 'absolute',
    left: 18,
    right: 18,
    bottom: 26,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: '100%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: R.pill,
    borderWidth: 1,
    backgroundColor: C.raised,
  },
  toastText: { flexShrink: 1, color: C.text, fontFamily: F.semi, fontSize: 13 },
});