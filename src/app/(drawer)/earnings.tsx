import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";

/* ------------------------------------------------------------------ */
/* CONFIG                                                              */
/* ------------------------------------------------------------------ */
// Web / iOS simulator: http://localhost:5000
// Android emulator:    http://10.0.2.2:5000
// Real phone:          http://<your-PC-LAN-IP>:5000
import { SERVER_URL as API_URL } from '../../../constants/server';

/* ------------------------------------------------------------------ */
/* THEME                                                               */
/* ------------------------------------------------------------------ */
const ORANGE = "#ff7a00";
const ORANGE_SOFT = "#ff9a42";
const BG = "#0a0a0d";
const CARD = "#121217";
const CARD_RAISED = "#17171e";
const BORDER = "#23232b";
const HAIRLINE = "#1c1c24";
const TEXT = "#f5f5f7";
const MUTED = "#8b8b97";
const GREEN = "#4ade80";
const AMBER = "#fbbf24";
const BLUE = "#7db8ff";

/* ------------------------------------------------------------------ */
/* TYPES                                                               */
/* ------------------------------------------------------------------ */
type Job = {
  _id?: string;
  id?: string;
  status: string;
  service: string;
  technicianEarning?: number;
  location?: string;
  address?: string;
  customerName?: string;
  customerPhone?: string;
  issue?: string;
  completedAt?: string;
  date?: string;
  createdAt?: string;
  rating?: number;
};

type EarningsResponse = {
  success: boolean;
  message?: string;
  totalEarnings: number;
  monthlyEarnings: number;
  weeklyEarnings: number;
  todayEarnings: number;
  completedJobs: number;
  jobs: Job[];
};

type Range = "all" | "today" | "week" | "month";

const RANGES: { key: Range; label: string }[] = [
  { key: "all", label: "All time" },
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
];

/* ------------------------------------------------------------------ */
/* HELPERS                                                             */
/* ------------------------------------------------------------------ */
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const jobDateRaw = (job: Job) =>
  job.completedAt || job.date || job.createdAt || "";

const toISODate = (raw: string) => {
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw.slice(0, 10);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
};

const toDisplayDate = (raw: string) => {
  if (!raw) return "-";
  const iso = /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) + "T12:00:00" : raw;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return raw;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

// "24 Nov" (used on the compact date button)
const toShortDate = (iso: string) => {
  const d = new Date(iso.slice(0, 10) + "T12:00:00");
  if (isNaN(d.getTime())) return iso;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

// Indian digit grouping: 1,23,456
const formatINR = (n: number) => {
  const s = String(Math.round(Math.abs(n)));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  const body = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3 : last3;
  return n < 0 ? `-${body}` : body;
};

const rupee = (n: number | undefined) => `₹${formatINR(Number(n) || 0)}`;

// IST-based date boundaries (same as the backend's completedAt)
const getPeriods = () => {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const monthPrefix = today.slice(0, 7);
  const t = new Date(today + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); // Monday
  const weekStart = t.toISOString().slice(0, 10);
  return { today, monthPrefix, weekStart };
};

/* ------------------------------------------------------------------ */
/* EARNINGS TRACKER (percentage change + comparison graph)             */
/* ------------------------------------------------------------------ */
type TrackMode = "week" | "month" | "year";
type IconName = React.ComponentProps<typeof Ionicons>["name"];

const TRACK_MODES: { key: TrackMode; label: string }[] = [
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
  { key: "year", label: "Year" },
];

const DAY_SHORT = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTH_SHORT = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const CHART_H = 130;
const SUM = (list: number[]) => list.reduce((n, v) => n + v, 0);

const parseISO = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const addDays = (iso: string, n: number) => {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const trimNum = (v: number) => String(Math.round(v * 10) / 10);
const formatCompact = (n: number) => {
  if (n >= 10000000) return `₹${trimNum(n / 10000000)}Cr`;
  if (n >= 100000) return `₹${trimNum(n / 100000)}L`;
  if (n >= 1000) return `₹${trimNum(n / 1000)}k`;
  return `₹${Math.round(n)}`;
};

const niceMax = (v: number) => {
  if (v <= 0) return 100;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return nice * pow;
};

type TrackData = {
  labels: string[];
  fullLabels: string[];
  cur: number[];
  prev: number[];
  elapsed: boolean[];
  curName: string;
  prevName: string;
  bestWord: string;
  barWidth: number;
};

const buildTrack = (mode: TrackMode, byDate: Record<string, number>): TrackData => {
  const { today, weekStart } = getPeriods();
  const keys = Object.keys(byDate);

  if (mode === "week") {
    const cur: number[] = [];
    const prev: number[] = [];
    const elapsed: boolean[] = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(weekStart, i);
      cur.push(byDate[d] || 0);
      prev.push(byDate[addDays(weekStart, i - 7)] || 0);
      elapsed.push(d <= today);
    }
    return {
      labels: DAY_SHORT,
      fullLabels: DAY_FULL,
      cur,
      prev,
      elapsed,
      curName: "This week",
      prevName: "previous week",
      bestWord: "Best day",
      barWidth: 18,
    };
  }

  if (mode === "month") {
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    const dayNow = Number(today.slice(8, 10));
    const curPrefix = today.slice(0, 7);
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    const prevPrefix = `${py}-${String(pm).padStart(2, "0")}`;
    const bucketOf = (day: number) => Math.min(3, Math.floor((day - 1) / 7));

    const cur = [0, 0, 0, 0];
    const prev = [0, 0, 0, 0];
    keys.forEach((k) => {
      const day = Number(k.slice(8, 10));
      if (k.startsWith(curPrefix)) cur[bucketOf(day)] += byDate[k];
      else if (k.startsWith(prevPrefix)) prev[bucketOf(day)] += byDate[k];
    });

    return {
      labels: ["1-7", "8-14", "15-21", "22+"],
      fullLabels: ["Days 1 to 7", "Days 8 to 14", "Days 15 to 21", "Day 22 onwards"],
      cur,
      prev,
      elapsed: [0, 1, 2, 3].map((i) => i * 7 + 1 <= dayNow),
      curName: "This month",
      prevName: "previous month",
      bestWord: "Best week",
      barWidth: 32,
    };
  }

  const y = Number(today.slice(0, 4));
  const mNow = Number(today.slice(5, 7)) - 1;
  const cur = new Array(12).fill(0);
  const prev = new Array(12).fill(0);
  keys.forEach((k) => {
    const ky = Number(k.slice(0, 4));
    const mi = Number(k.slice(5, 7)) - 1;
    if (ky === y) cur[mi] += byDate[k];
    else if (ky === y - 1) prev[mi] += byDate[k];
  });

  return {
    labels: MONTH_SHORT,
    fullLabels: MONTH_FULL,
    cur,
    prev,
    elapsed: cur.map((_, i) => i <= mNow),
    curName: "This year",
    prevName: "previous year",
    bestWord: "Best month",
    barWidth: 11,
  };
};

const pctChange = (cur: number, prev: number) =>
  prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;

const EarningsTracker = ({ jobs }: { jobs: Job[] }) => {
  const [mode, setMode] = useState<TrackMode>("week");
  const [picked, setPicked] = useState<number | null>(null);
  const [plotW, setPlotW] = useState(0);

  // earnings per completed date (YYYY-MM-DD)
  const byDate = useMemo(() => {
    const map: Record<string, number> = {};
    jobs.forEach((j) => {
      const d = toISODate(jobDateRaw(j));
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        map[d] = (map[d] || 0) + (Number(j.technicianEarning) || 0);
      }
    });
    return map;
  }, [jobs]);

  const t = useMemo(() => buildTrack(mode, byDate), [mode, byDate]);

  const curTotal = SUM(t.cur);
  // like-for-like: only count the part of the previous period that has "elapsed" in this one
  const prevSame = t.prev.reduce((n, v, i) => n + (t.elapsed[i] ? v : 0), 0);
  const change = pctChange(curTotal, prevSame);

  const trendColor =
    change === null ? MUTED : change > 0 ? GREEN : change < 0 ? "#f87171" : AMBER;
  const trendBg =
    change === null
      ? "transparent"
      : change > 0
      ? "rgba(74,222,128,0.10)"
      : change < 0
      ? "rgba(248,113,113,0.10)"
      : "rgba(251,191,36,0.10)";
  const trendBorder =
    change === null
      ? "transparent"
      : change > 0
      ? "rgba(74,222,128,0.25)"
      : change < 0
      ? "rgba(248,113,113,0.25)"
      : "rgba(251,191,36,0.25)";
  const trendIcon: IconName =
    change !== null && change > 0
      ? "trending-up"
      : change !== null && change < 0
      ? "trending-down"
      : "remove";

  const trendNote =
    change !== null
      ? `from ${t.prevName}`
      : curTotal > 0
      ? `No earnings in ${t.prevName} to compare`
      : "No earnings yet";

  const maxVal = niceMax(Math.max(...t.cur));
  const barH = (v: number) => (v > 0 ? Math.max(4, (v / maxVal) * CHART_H) : 2);
  const ticks = [1, 0.5, 0];

  const groupW = plotW > 0 ? plotW / t.labels.length : 0;
  const barW = groupW > 0 ? Math.min(t.barWidth, Math.floor(groupW * 0.6)) : t.barWidth;

  const bestIdx = t.cur.reduce((b, v, i) => (v > t.cur[b] ? i : b), 0);

  const changeMode = (m: TrackMode) => {
    setMode(m);
    setPicked(null);
  };

  const pickedShare =
    picked !== null && curTotal > 0 && t.cur[picked] > 0
      ? Math.round((t.cur[picked] / curTotal) * 100)
      : null;

  return (
    <View style={styles.trackCard}>
      {/* Segmented control */}
      <View style={styles.segment}>
        {TRACK_MODES.map((m) => {
          const active = m.key === mode;
          return (
            <TouchableOpacity
              key={m.key}
              style={[styles.segmentItem, active && styles.segmentItemActive]}
              onPress={() => changeMode(m.key)}
              activeOpacity={0.85}
            >
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                {m.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Summary */}
      <View style={styles.trackSummary}>
        <View style={{ flex: 1 }}>
          <Text style={styles.trackLabel}>{t.curName}</Text>
          <Text style={styles.trackValue} numberOfLines={1} adjustsFontSizeToFit>
            {rupee(curTotal)}
          </Text>
        </View>
      </View>

      <View style={styles.trendRow}>
        {change !== null ? (
          <View
            style={[
              styles.trendPill,
              { backgroundColor: trendBg, borderColor: trendBorder },
            ]}
          >
            <Ionicons name={trendIcon} size={16} color={trendColor} />
            <Text style={[styles.trendPercent, { color: trendColor }]}>
              {change > 0 ? `+${change}%` : `${change}%`}
            </Text>
            <Text style={styles.trendNote}>{trendNote}</Text>
          </View>
        ) : (
          <Text style={styles.trendNote}>{trendNote}</Text>
        )}
      </View>

      {/* Chart */}
      <View style={styles.chartWrap}>
        <View style={styles.yAxis}>
          {ticks.map((f) => (
            <Text
              key={f}
              style={[styles.yLabel, { top: CHART_H * (1 - f) - 7 }]}
            >
              {formatCompact(maxVal * f)}
            </Text>
          ))}
        </View>

        <View
          style={{ flex: 1 }}
          onLayout={(e) => setPlotW(Math.floor(e.nativeEvent.layout.width))}
        >
          {ticks.map((f) => (
            <View
              key={f}
              style={[styles.gridLine, { top: Math.min(CHART_H - 1, CHART_H * (1 - f)) }]}
            />
          ))}

          <View style={[styles.barsRow, plotW > 0 && { width: plotW }]}>
            {t.labels.map((label, i) => (
              <TouchableOpacity
                key={`${label}-${i}`}
                style={[
                  styles.barGroup,
                  groupW > 0 ? { width: groupW } : { flex: 1 },
                  picked === i && styles.groupPicked,
                ]}
                activeOpacity={0.7}
                onPress={() => setPicked(picked === i ? null : i)}
              >
                <View style={styles.bars}>
                  <View
                    style={[
                      styles.bar,
                      {
                        width: barW,
                        height: barH(t.cur[i]),
                        backgroundColor: ORANGE,
                        opacity: !t.elapsed[i] ? 0.2 : t.cur[i] > 0 ? 1 : 0.5,
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.xLabel, picked === i && { color: TEXT }]}>
                  {label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>

      {/* Detail line */}
      <View style={styles.insight}>
        {picked !== null ? (
          <>
            <Text style={styles.insightTitle}>{t.fullLabels[picked]}</Text>
            <View style={styles.insightRow}>
              <Text style={[styles.insightValue, { color: ORANGE_SOFT }]}>
                {rupee(t.cur[picked])}
              </Text>
              {pickedShare !== null && (
                <Text style={styles.insightMuted}>
                  {pickedShare}% of {t.curName.toLowerCase()}
                </Text>
              )}
            </View>
          </>
        ) : t.cur[bestIdx] > 0 ? (
          <View style={styles.insightRow}>
            <Ionicons name="trophy-outline" size={15} color={AMBER} />
            <Text style={styles.insightMuted}>
              {t.bestWord}: {t.fullLabels[bestIdx]}
            </Text>
            <Text style={[styles.insightValue, { color: AMBER }]}>
              {rupee(t.cur[bestIdx])}
            </Text>
          </View>
        ) : (
          <Text style={styles.insightMuted}>
            No earnings yet in this period. Tap a bar once you have some.
          </Text>
        )}
      </View>
    </View>
  );
};

/* ------------------------------------------------------------------ */
/* DATE PICKER (in-app calendar, no extra package needed)              */
/* ------------------------------------------------------------------ */
const DatePickerModal = ({
  visible,
  value,
  markedDates,
  onClose,
  onSelect,
  onClear,
}: {
  visible: boolean;
  value: string;
  markedDates: Set<string>;
  onClose: () => void;
  onSelect: (iso: string) => void;
  onClear: () => void;
}) => {
  const today = getPeriods().today;
  const [view, setView] = useState(() => {
    const seed = value || today;
    return { y: Number(seed.slice(0, 4)), m: Number(seed.slice(5, 7)) - 1 };
  });

  // jump to the selected month (or this month) every time the calendar opens
  useEffect(() => {
    if (visible) {
      const seed = value || getPeriods().today;
      setView({ y: Number(seed.slice(0, 4)), m: Number(seed.slice(5, 7)) - 1 });
    }
  }, [visible, value]);

  const ty = Number(today.slice(0, 4));
  const tm = Number(today.slice(5, 7)) - 1;
  const atCurrentMonth = view.y > ty || (view.y === ty && view.m >= tm);

  const offset = (new Date(Date.UTC(view.y, view.m, 1)).getUTCDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();

  const cells: (number | null)[] = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const rows: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));

  const go = (delta: number) =>
    setView((v) => {
      const d = new Date(Date.UTC(v.y, v.m + delta, 1));
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
    });

  const isoOf = (day: number) =>
    `${view.y}-${String(view.m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />

        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Select date</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={18} color={TEXT} />
            </TouchableOpacity>
          </View>

          <View style={styles.calBody}>
            {/* Month navigation */}
            <View style={styles.calNav}>
              <TouchableOpacity
                style={styles.calArrow}
                onPress={() => go(-1)}
                activeOpacity={0.8}
              >
                <Ionicons name="chevron-back" size={18} color={TEXT} />
              </TouchableOpacity>

              <Text style={styles.calMonth}>
                {MONTH_FULL[view.m]} {view.y}
              </Text>

              <TouchableOpacity
                style={[styles.calArrow, atCurrentMonth && styles.calArrowOff]}
                onPress={() => go(1)}
                disabled={atCurrentMonth}
                activeOpacity={0.8}
              >
                <Ionicons name="chevron-forward" size={18} color={TEXT} />
              </TouchableOpacity>
            </View>

            {/* Weekdays */}
            <View style={styles.calWeekRow}>
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <Text key={d} style={styles.calWeekText}>
                  {d}
                </Text>
              ))}
            </View>

            {/* Days */}
            {rows.map((row, ri) => (
              <View key={ri} style={styles.calRow}>
                {row.map((day, ci) => {
                  if (day === null) return <View key={ci} style={styles.calCell} />;
                  const iso = isoOf(day);
                  const isSel = iso === value;
                  const isToday = iso === today;
                  const future = iso > today;
                  const hasEarning = markedDates.has(iso);
                  return (
                    <TouchableOpacity
                      key={ci}
                      style={styles.calCell}
                      disabled={future}
                      activeOpacity={0.7}
                      onPress={() => onSelect(iso)}
                    >
                      <View
                        style={[
                          styles.calDay,
                          isSel && styles.calDaySel,
                          !isSel && isToday && styles.calDayToday,
                        ]}
                      >
                        <Text
                          style={[
                            styles.calDayText,
                            isSel && styles.calDayTextSel,
                            future && styles.calDayTextOff,
                          ]}
                        >
                          {day}
                        </Text>
                        {hasEarning && (
                          <View
                            style={[
                              styles.calDot,
                              isSel && { backgroundColor: "#1a0d00" },
                            ]}
                          />
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}

            <Text style={styles.calHint}>Dots mark the days you earned money.</Text>

            {/* Footer */}
            <View style={styles.calFooter}>
              {value.length > 0 && (
                <TouchableOpacity style={styles.calBtn} onPress={onClear} activeOpacity={0.85}>
                  <Text style={styles.calBtnText}>Clear date</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[styles.calBtn, styles.calBtnFilled]}
                onPress={() => onSelect(today)}
                activeOpacity={0.85}
              >
                <Text style={[styles.calBtnText, styles.calBtnTextFilled]}>Today</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

/* ------------------------------------------------------------------ */
/* SCREEN                                                              */
/* ------------------------------------------------------------------ */
export default function Earnings() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<EarningsResponse | null>(null);

  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [dateFilter, setDateFilter] = useState(""); // YYYY-MM-DD
  const [range, setRange] = useState<Range>("all");

  const [selected, setSelected] = useState<Job | null>(null);

  // always start at the top: reset the scroll when the screen is opened and when it is left
  const listRef = useRef<FlatList<Job>>(null);
  useFocusEffect(
    useCallback(() => {
      const toTop = () => listRef.current?.scrollToOffset({ offset: 0, animated: false });
      toTop();
      return toTop;
    }, [])
  );

  const loadEarnings = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem("technicianToken");
      const techRaw = await AsyncStorage.getItem("technician");
      const technician = techRaw ? JSON.parse(techRaw) : null;

      if (!token || !technician) {
        Alert.alert("Session expired", "Please log in again.");
        return;
      }

      const headers = { Authorization: `Bearer ${token}` };

      const [jobsRes, reviewsRes] = await Promise.all([
        fetch(`${API_URL}/api/technician/jobs/${technician.id}`, { headers }),
        fetch(`${API_URL}/api/technician/reviews/${technician.id}`, { headers }),
      ]);

      const jobsJson = await jobsRes.json();
      if (!jobsJson.success) {
        Alert.alert("Error", jobsJson.message || "Could not load earnings.");
        return;
      }

      // Customer ratings (optional - earnings still load if this fails)
      const ratingByBooking: Record<string, number> = {};
      try {
        const reviewsJson = await reviewsRes.json();
        if (reviewsJson.success) {
          (reviewsJson.reviews || []).forEach((r: any) => {
            if (r.bookingId) ratingByBooking[r.bookingId] = Number(r.rating) || 0;
          });
        }
      } catch (e) {
        console.log("Reviews load failed", e);
      }

      const jobs: Job[] = (jobsJson.jobs || []).map((j: Job) => ({
        ...j,
        rating: j.rating ?? ratingByBooking[j.id || ""],
      }));

      const done = jobs.filter((j) => j.status === "Completed");
      const { today, monthPrefix, weekStart } = getPeriods();

      const sum = (list: Job[]) =>
        list.reduce((n, j) => n + (Number(j.technicianEarning) || 0), 0);
      const dateOf = (j: Job) => toISODate(jobDateRaw(j));

      setData({
        success: true,
        totalEarnings: sum(done),
        monthlyEarnings: sum(done.filter((j) => dateOf(j).startsWith(monthPrefix))),
        weeklyEarnings: sum(done.filter((j) => dateOf(j) >= weekStart && dateOf(j) <= today)),
        todayEarnings: sum(done.filter((j) => dateOf(j) === today)),
        completedJobs: done.length,
        jobs,
      });
    } catch (error) {
      console.log(error);
      Alert.alert("Network error", "Could not reach the server.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadEarnings();
  }, [loadEarnings]);

  const onRefresh = () => {
    setRefreshing(true);
    loadEarnings();
  };

  const completedJobs = useMemo(
    () => (data?.jobs || []).filter((j) => j.status === "Completed"),
    [data]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const p = getPeriods();
    return completedJobs.filter((job) => {
      const d = toISODate(jobDateRaw(job));
      if (dateFilter && d !== dateFilter) return false;
      if (range === "today" && d !== p.today) return false;
      if (range === "week" && !(d >= p.weekStart && d <= p.today)) return false;
      if (range === "month" && !d.startsWith(p.monthPrefix)) return false;
      if (q) {
        const hay = `${job.issue || ""} ${job.service} ${job.customerName || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [completedJobs, search, dateFilter, range]);

  const hasFilters = search.length > 0 || dateFilter.length > 0 || range !== "all";

  const clearFilters = () => {
    setSearch("");
    setDateFilter("");
    setRange("all");
  };

  const pickRange = (r: Range) => {
    setRange(r);
    setDateFilter("");
  };

  const pickDate = (iso: string) => {
    setDateFilter(iso);
    setRange("all");
    setCalendarOpen(false);
  };

  // days that have earnings (shown as dots in the calendar)
  const markedDates = useMemo(
    () => new Set(completedJobs.map((j) => toISODate(jobDateRaw(j)))),
    [completedJobs]
  );

  const callCustomer = (phone?: string) => {
    if (!phone) return;
    Linking.openURL(`tel:${phone}`).catch(() =>
      Alert.alert("Error", "Could not open the phone app.")
    );
  };

  if (loading) {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator size="large" color={ORANGE} />
      </View>
    );
  }

  const periodStats = [
    { label: "This month", value: rupee(data?.monthlyEarnings), color: ORANGE_SOFT },
    { label: "This week", value: rupee(data?.weeklyEarnings), color: AMBER },
    { label: "Today", value: rupee(data?.todayEarnings), color: BLUE },
  ];

  return (
    <View style={styles.screen}>
      <FlatList
        ref={listRef}
        data={filtered}
        keyExtractor={(item, i) => item._id || item.id || String(i)}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={ORANGE}
            colors={[ORANGE]}
            progressBackgroundColor={CARD_RAISED}
          />
        }
        ListHeaderComponent={
          <View>
            {/* Hero: the one memorable element on this screen */}
            <View style={styles.hero}>
              <View style={styles.heroGlowLarge} />

              <View style={styles.heroTop}>
                <View style={styles.heroIcon}>
                  <Ionicons name="wallet" size={18} color={ORANGE} />
                </View>
                <Text style={styles.heroLabel}>Total earnings</Text>
              </View>

              <Text
                style={styles.heroValue}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {rupee(data?.totalEarnings)}
              </Text>

              <View style={styles.heroDivider} />

              <View style={styles.periodRow}>
                {periodStats.map((s, i) => (
                  <View
                    key={s.label}
                    style={[styles.periodItem, i > 0 && styles.periodItemBorder]}
                  >
                    <Text
                      style={[styles.periodValue, { color: s.color }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {s.value}
                    </Text>
                    <Text style={styles.periodLabel}>{s.label}</Text>
                  </View>
                ))}
              </View>
            </View>

            {/* Track earnings */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Track earnings</Text>
            </View>
            <EarningsTracker jobs={completedJobs} />

            {/* Section header */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Earning history</Text>
              {hasFilters && (
                <TouchableOpacity onPress={clearFilters} hitSlop={10}>
                  <Text style={styles.resetText}>Reset filters</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Search + date picker (one row) */}
            <View style={styles.searchRow}>
              <View
                style={[
                  styles.inputBox,
                  styles.searchFlex,
                  searchFocused && styles.inputBoxFocused,
                ]}
              >
                <Ionicons
                  name="search"
                  size={18}
                  color={searchFocused ? ORANGE : MUTED}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Search by problem or customer"
                  placeholderTextColor={MUTED}
                  value={search}
                  onChangeText={setSearch}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  returnKeyType="search"
                  selectionColor={ORANGE}
                />
                {search.length > 0 && (
                  <TouchableOpacity onPress={() => setSearch("")} hitSlop={10}>
                    <Ionicons name="close-circle" size={18} color={MUTED} />
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity
                style={[styles.dateBtn, dateFilter.length > 0 && styles.dateBtnActive]}
                onPress={() => setCalendarOpen(true)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="calendar-outline"
                  size={18}
                  color={dateFilter ? ORANGE : MUTED}
                />
                {dateFilter.length > 0 && (
                  <>
                    <Text style={styles.dateBtnText}>{toShortDate(dateFilter)}</Text>
                    <TouchableOpacity onPress={() => setDateFilter("")} hitSlop={10}>
                      <Ionicons name="close-circle" size={16} color={MUTED} />
                    </TouchableOpacity>
                  </>
                )}
              </TouchableOpacity>
            </View>

            {/* Period chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipScroll}
              keyboardShouldPersistTaps="handled"
            >
              {RANGES.map((r) => {
                const active = r.key === range && !dateFilter;
                return (
                  <TouchableOpacity
                    key={r.key}
                    onPress={() => pickRange(r.key)}
                    style={[styles.chip, active && styles.chipActive]}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}

            </ScrollView>

            {/* Result summary */}
            <View style={styles.summaryRow}>
              <Text style={styles.summaryText}>
                {filtered.length} {filtered.length === 1 ? "transaction" : "transactions"}
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIcon}>
              <Ionicons
                name={completedJobs.length === 0 ? "wallet-outline" : "search-outline"}
                size={28}
                color={ORANGE_SOFT}
              />
            </View>
            <Text style={styles.emptyTitle}>
              {completedJobs.length === 0 ? "No earnings yet" : "Nothing matches"}
            </Text>
            <Text style={styles.empty}>
              {completedJobs.length === 0
                ? "Complete a job and your earnings will appear here."
                : "Try a different search or reset the filters."}
            </Text>
            {completedJobs.length > 0 && hasFilters && (
              <TouchableOpacity
                style={styles.emptyBtn}
                onPress={clearFilters}
                activeOpacity={0.85}
              >
                <Text style={styles.emptyBtnText}>Reset filters</Text>
              </TouchableOpacity>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.row}
            activeOpacity={0.75}
            onPress={() => setSelected(item)}
          >
            <View style={styles.rowIcon}>
              <Ionicons name="construct" size={18} color={GREEN} />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle} numberOfLines={2}>
                {item.issue || item.service}
              </Text>

              {!!item.customerName && (
                <Text style={styles.rowSub} numberOfLines={1}>
                  {item.customerName}
                </Text>
              )}

              <View style={styles.metaRow}>
                <Ionicons name="calendar-outline" size={12} color={MUTED} />
                <Text style={styles.rowMeta}>{toDisplayDate(jobDateRaw(item))}</Text>
              </View>
            </View>

            <Text style={styles.rowAmount}>+{rupee(item.technicianEarning)}</Text>
          </TouchableOpacity>
        )}
      />

      {/* Transaction details (bottom sheet) */}
      <Modal
        visible={!!selected}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <View style={styles.backdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setSelected(null)}
          />

          <View style={styles.sheet}>
            <View style={styles.handle} />

            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Transaction details</Text>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setSelected(null)}
                hitSlop={8}
              >
                <Ionicons name="close" size={18} color={TEXT} />
              </TouchableOpacity>
            </View>

            {selected && (
              <ScrollView
                contentContainerStyle={styles.sheetBody}
                showsVerticalScrollIndicator={false}
              >
                {/* Amount */}
                <View style={styles.amountCard}>
                  <Text style={styles.amountService} numberOfLines={2}>
                    {selected.service}
                  </Text>
                  <Text style={styles.amountLabel}>You earned</Text>
                  <Text style={styles.amountValue}>
                    {rupee(selected.technicianEarning)}
                  </Text>
                </View>

                {/* Details */}
                <View style={styles.group}>
                  <DetailRow
                    icon="person-outline"
                    label="Customer"
                    value={selected.customerName}
                  />

                  <View style={styles.rowDivider} />

                  <DetailRow
                    icon="call-outline"
                    label="Phone number"
                    value={selected.customerPhone}
                    action={
                      selected.customerPhone ? (
                        <TouchableOpacity
                          style={styles.callBtn}
                          onPress={() => callCustomer(selected.customerPhone)}
                          activeOpacity={0.85}
                        >
                          <Ionicons name="call" size={14} color="#fff" />
                          <Text style={styles.callText}>Call</Text>
                        </TouchableOpacity>
                      ) : undefined
                    }
                  />

                  <View style={styles.rowDivider} />

                  <DetailRow
                    icon="alert-circle-outline"
                    label="Issue reported"
                    value={selected.issue}
                  />

                  <View style={styles.rowDivider} />

                  <DetailRow
                    icon="location-outline"
                    label="Customer address"
                    value={selected.address || selected.location}
                  />

                  <View style={styles.rowDivider} />

                  <DetailRow
                    icon="checkmark-done-outline"
                    label="Completed on"
                    value={toDisplayDate(jobDateRaw(selected))}
                  />
                </View>

                {/* Rating */}
                <View style={styles.ratingCard}>
                  <View>
                    <Text style={styles.ratingLabel}>Customer rating</Text>
                    {!selected.rating && (
                      <Text style={styles.ratingEmpty}>Not rated yet</Text>
                    )}
                  </View>
                  {!!selected.rating && (
                    <View style={styles.starRow}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Ionicons
                          key={n}
                          name={n <= (selected.rating || 0) ? "star" : "star-outline"}
                          size={20}
                          color={n <= (selected.rating || 0) ? AMBER : "#3a3a44"}
                        />
                      ))}
                    </View>
                  )}
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Date picker */}
      <DatePickerModal
        visible={calendarOpen}
        value={dateFilter}
        markedDates={markedDates}
        onClose={() => setCalendarOpen(false)}
        onSelect={pickDate}
        onClear={() => {
          setDateFilter("");
          setCalendarOpen(false);
        }}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* SMALL COMPONENTS                                                    */
/* ------------------------------------------------------------------ */
const DetailRow = ({
  icon,
  label,
  value,
  action,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  value?: string;
  action?: React.ReactNode;
}) => (
  <View style={styles.detailRow}>
    <View style={styles.detailIcon}>
      <Ionicons name={icon} size={16} color={ORANGE_SOFT} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value || "-"}</Text>
    </View>
    {action}
  </View>
);

/* ------------------------------------------------------------------ */
/* STYLES                                                              */
/* ------------------------------------------------------------------ */
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG },
  center: { alignItems: "center", justifyContent: "center" },
  content: { padding: 18, paddingBottom: 48 },

  // Hero
  hero: {
    backgroundColor: CARD,
    borderColor: "rgba(255,122,0,0.35)",
    borderWidth: 1,
    borderRadius: 28,
    padding: 22,
    marginBottom: 26,
    overflow: "hidden",
  },
  heroGlowLarge: {
    position: "absolute",
    top: -70,
    right: -50,
    width: 150,
    height: 160,
    borderRadius: 100,
    backgroundColor: "rgba(255,122,0,0.10)",
  },
  heroTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  heroIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "rgba(255,122,0,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroLabel: { color: MUTED, fontSize: 14, fontWeight: "600" },
  heroValue: {
    color: TEXT,
    fontSize: 46,
    fontWeight: "800",
    letterSpacing: -1,
    marginTop: 16,
  },
  heroDivider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.07)",
    marginTop: 20,
    marginBottom: 16,
  },
  periodRow: { flexDirection: "row" },
  periodItem: { flex: 1, paddingHorizontal: 4 },
  periodItemBorder: {
    borderLeftWidth: 1,
    borderLeftColor: "rgba(255,255,255,0.07)",
    paddingLeft: 14,
  },
  periodValue: { fontSize: 19, fontWeight: "800" },
  periodLabel: { color: MUTED, fontSize: 12, fontWeight: "600", marginTop: 4 },

  // Tracker
  trackCard: {
    backgroundColor: CARD,
    borderColor: HAIRLINE,
    borderWidth: 1,
    borderRadius: 24,
    padding: 16,
    marginBottom: 28,
  },
  segment: {
    flexDirection: "row",
    backgroundColor: CARD_RAISED,
    borderRadius: 14,
    padding: 4,
    marginBottom: 18,
  },
  segmentItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 9,
    borderRadius: 11,
  },
  segmentItemActive: { backgroundColor: ORANGE },
  segmentText: { color: MUTED, fontSize: 13, fontWeight: "700" },
  segmentTextActive: { color: "#1a0d00", fontWeight: "800" },

  trackSummary: { flexDirection: "row", alignItems: "center", gap: 12 },
  trackLabel: { color: MUTED, fontSize: 13, fontWeight: "600" },
  trackValue: {
    color: TEXT,
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginTop: 2,
  },
  trendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 10,
    marginBottom: 20,
  },
  trendPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  trendPercent: { fontSize: 15, fontWeight: "800" },
  trendNote: { color: MUTED, fontSize: 13, fontWeight: "600", flexShrink: 1 },

  chartWrap: { flexDirection: "row" },
  yAxis: { width: 42, height: CHART_H, marginRight: 4 },
  yLabel: {
    position: "absolute",
    right: 4,
    color: MUTED,
    fontSize: 10,
    fontWeight: "600",
  },
  gridLine: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: HAIRLINE,
  },
  barsRow: { flexDirection: "row" },
  barGroup: {
    alignItems: "center",
    borderRadius: 10,
    paddingBottom: 4,
  },
  groupPicked: { backgroundColor: "rgba(255,122,0,0.08)" },
  bars: {
    height: CHART_H,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 3,
  },
  bar: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  xLabel: { color: MUTED, fontSize: 11, fontWeight: "600", marginTop: 8 },

  insight: {
    marginTop: 16,
    backgroundColor: CARD_RAISED,
    borderRadius: 16,
    padding: 14,
    minHeight: 50,
    justifyContent: "center",
  },
  insightTitle: { color: MUTED, fontSize: 12, fontWeight: "600", marginBottom: 6 },
  insightRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  insightValue: { fontSize: 16, fontWeight: "800" },
  insightMuted: { color: MUTED, fontSize: 13, fontWeight: "600" },
  insightPct: { fontSize: 13, fontWeight: "800" },

  // Section
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  sectionTitle: { color: TEXT, fontSize: 20, fontWeight: "800" },
  resetText: { color: ORANGE, fontSize: 13, fontWeight: "700" },

  // Inputs
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: CARD,
    borderColor: BORDER,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  inputBoxFocused: { borderColor: ORANGE },
  searchRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  searchFlex: { flex: 1, marginBottom: 0 },
  dateBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: CARD,
    borderColor: BORDER,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 15,
  },
  dateBtnActive: {
    borderColor: ORANGE,
    backgroundColor: "rgba(255,122,0,0.08)",
  },
  dateBtnText: { color: TEXT, fontSize: 13, fontWeight: "700" },
  input: { flex: 1, color: TEXT, paddingVertical: 14, fontSize: 14 },

  // Chips
  chipScroll: { flexGrow: 0, marginBottom: 14 },
  chip: {
    borderColor: BORDER,
    borderWidth: 1,
    backgroundColor: CARD,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
    marginRight: 8,
    justifyContent: "center",
  },
  chipActive: { backgroundColor: ORANGE, borderColor: ORANGE },
  chipText: { color: MUTED, fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: "#1a0d00", fontWeight: "800" },

  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  summaryText: { color: MUTED, fontSize: 13, fontWeight: "600" },

  // Rows
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: CARD,
    borderColor: HAIRLINE,
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
    marginBottom: 10,
  },
  rowIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: "rgba(74,222,128,0.10)",
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { color: TEXT, fontSize: 15, fontWeight: "700" },
  rowSub: { color: "#b4b4be", fontSize: 13, marginTop: 3 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 5 },
  rowMeta: { color: MUTED, fontSize: 12 },
  rowRight: { alignItems: "flex-end", gap: 6 },
  rowAmount: { color: GREEN, fontSize: 17, fontWeight: "800" },

  // Empty
  emptyWrap: { alignItems: "center", marginTop: 36, paddingHorizontal: 24 },
  emptyIcon: {
    width: 68,
    height: 68,
    borderRadius: 24,
    backgroundColor: "rgba(255,122,0,0.10)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emptyTitle: { color: TEXT, fontSize: 17, fontWeight: "800", marginBottom: 6 },
  empty: { color: MUTED, textAlign: "center", lineHeight: 21, fontSize: 14 },
  emptyBtn: {
    marginTop: 18,
    borderColor: ORANGE,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 22,
    paddingVertical: 10,
  },
  emptyBtnText: { color: ORANGE, fontWeight: "700", fontSize: 14 },

  // Calendar
  calBody: { padding: 16, paddingTop: 4, paddingBottom: 32 },
  calNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  calMonth: { color: TEXT, fontSize: 17, fontWeight: "800" },
  calArrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: CARD_RAISED,
    alignItems: "center",
    justifyContent: "center",
  },
  calArrowOff: { opacity: 0.3 },
  calWeekRow: { flexDirection: "row", marginBottom: 6 },
  calWeekText: {
    flex: 1,
    textAlign: "center",
    color: MUTED,
    fontSize: 12,
    fontWeight: "700",
  },
  calRow: { flexDirection: "row" },
  calCell: { flex: 1, height: 46, alignItems: "center", justifyContent: "center" },
  calDay: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  calDaySel: { backgroundColor: ORANGE },
  calDayToday: { borderWidth: 1.5, borderColor: ORANGE },
  calDayText: { color: TEXT, fontSize: 14, fontWeight: "600" },
  calDayTextSel: { color: "#1a0d00", fontWeight: "800" },
  calDayTextOff: { color: "#3a3a44" },
  calDot: {
    position: "absolute",
    bottom: 4,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: ORANGE,
  },
  calHint: { color: MUTED, fontSize: 12, textAlign: "center", marginTop: 12 },
  calFooter: { flexDirection: "row", gap: 10, marginTop: 16 },
  calBtn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: ORANGE,
  },
  calBtnFilled: { backgroundColor: ORANGE },
  calBtnText: { color: ORANGE, fontWeight: "800", fontSize: 14 },
  calBtnTextFilled: { color: "#1a0d00" },

  // Bottom sheet
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#0e0e13",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderColor: BORDER,
    borderWidth: 1,
    borderBottomWidth: 0,
    maxHeight: "92%",
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#2e2e38",
    marginTop: 10,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
  },
  sheetTitle: { color: TEXT, fontSize: 18, fontWeight: "800" },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: CARD_RAISED,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetBody: { padding: 16, paddingTop: 4, paddingBottom: 36, gap: 12 },

  amountCard: {
    backgroundColor: "rgba(74,222,128,0.07)",
    borderColor: "rgba(74,222,128,0.22)",
    borderWidth: 1,
    borderRadius: 22,
    padding: 18,
  },
  amountService: { color: TEXT, fontSize: 16, fontWeight: "700" },
  amountLabel: { color: MUTED, fontSize: 12, fontWeight: "600", marginTop: 14 },
  amountValue: {
    color: GREEN,
    fontSize: 36,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginTop: 2,
  },

  group: {
    backgroundColor: CARD,
    borderColor: HAIRLINE,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
  },
  rowDivider: { height: 1, backgroundColor: HAIRLINE, marginLeft: 46 },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
  },
  detailIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: "rgba(255,122,0,0.10)",
    alignItems: "center",
    justifyContent: "center",
  },
  detailLabel: { color: MUTED, fontSize: 12, fontWeight: "600" },
  detailValue: {
    color: TEXT,
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 21,
    marginTop: 2,
  },

  callBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#16a34a",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  callText: { color: "#fff", fontSize: 13, fontWeight: "800" },

  ratingCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(251,191,36,0.06)",
    borderColor: "rgba(251,191,36,0.20)",
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
  },
  ratingLabel: { color: "#fcd34d", fontSize: 13, fontWeight: "700" },
  ratingEmpty: { color: MUTED, fontSize: 13, marginTop: 4 },
  starRow: { flexDirection: "row", gap: 3 },
});