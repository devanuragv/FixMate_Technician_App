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
// Real phone: http://<your-PC-LAN-IP>:5000  (routes live under /api)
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

/* ------------------------------------------------------------------ */
/* TYPES                                                               */
/* ------------------------------------------------------------------ */
type IconName = React.ComponentProps<typeof Ionicons>["name"];

type Job = {
  id: string;
  status: string;
  service: string;
  issue?: string;
  location?: string;
  bookingDate?: string;
  customerName?: string;
  customerPhone?: string;
  technicianEarning?: number;
  userRating?: number;
  rating?: number;
  createdAt?: any;
  completedAt?: any;
};

const STATUS_FILTERS = ["All", "Assigned", "In Progress", "Completed"];

/* ------------------------------------------------------------------ */
/* HELPERS (same logic as the web dashboard)                           */
/* ------------------------------------------------------------------ */

// Supports Firestore Timestamp, ISO string and number
const toDate = (value: any): Date | null => {
  if (!value) return null;

  if (typeof value === "object") {
    const seconds = value.seconds ?? value._seconds;
    const nanos = value.nanoseconds ?? value._nanoseconds ?? 0;
    if (seconds !== undefined && seconds !== null) {
      return new Date(Number(seconds) * 1000 + Number(nanos) / 1e6);
    }
    return null;
  }

  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
};

// "2026-11-24" in India time
const toISTDate = (d: Date) =>
  new Date(d.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

const completedDateText = (job: Job) => {
  // backend saves completedAt as a plain "YYYY-MM-DD" (IST) string
  if (typeof job.completedAt === "string" && /^\d{4}-\d{2}-\d{2}/.test(job.completedAt)) {
    return job.completedAt.slice(0, 10);
  }
  const d = toDate(job.completedAt);
  if (d) return toISTDate(d);
  return job.bookingDate || "-";
};

const createdTime = (job: Job) => toDate(job.createdAt)?.getTime() ?? 0;

// Indian digit grouping: 1,23,456
const formatINR = (n: number) => {
  const s = String(Math.round(Math.abs(n)));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  const body = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3 : last3;
  return n < 0 ? `-${body}` : body;
};

const rupee = (n?: number) => `₹${formatINR(Number(n) || 0)}`;

const STATUS_COLORS: Record<string, { bg: string; fg: string; border: string }> = {
  Completed: { bg: "rgba(34,197,94,0.10)", fg: "#63e28b", border: "rgba(34,197,94,0.25)" },
  "In Progress": { bg: "rgba(245,185,66,0.10)", fg: "#ffd06b", border: "rgba(245,185,66,0.25)" },
  Assigned: { bg: "rgba(255,122,0,0.10)", fg: "#ff9a42", border: "rgba(255,122,0,0.25)" },
  "On The Way": { bg: "rgba(96,165,250,0.10)", fg: "#7db8ff", border: "rgba(96,165,250,0.25)" },
  Cancelled: { bg: "rgba(255,77,77,0.10)", fg: "#ff7777", border: "rgba(255,77,77,0.25)" },
};

const STATUS_ICONS: Record<string, IconName> = {
  Completed: "checkmark-circle",
  "In Progress": "time",
  Assigned: "clipboard",
  "On The Way": "navigate",
  Cancelled: "close-circle",
};

const statusStyle = (status: string) =>
  STATUS_COLORS[status] || {
    bg: "rgba(255,255,255,0.06)",
    fg: "#bfc2cb",
    border: "#282830",
  };

const statusIcon = (status: string): IconName =>
  STATUS_ICONS[status] || "ellipse-outline";

/* ------------------------------------------------------------------ */
/* SCREEN                                                              */
/* ------------------------------------------------------------------ */
export default function WorkHistory() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);

  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [statusFilter, setStatusFilter] = useState("All");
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

  const loadJobs = useCallback(async () => {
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

      const data = await jobsRes.json();

      if (!data.success) {
        Alert.alert("Error", data.message || "Could not load work history.");
        return;
      }

      // Customer ratings (optional - history still loads if this fails)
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

      // newest request first
      const sorted: Job[] = [...(data.jobs || [])]
        .map((j: Job) => ({ ...j, rating: j.userRating ?? ratingByBooking[j.id] }))
        .sort((a, b) => {
          const ta = createdTime(a);
          const tb = createdTime(b);
          if (ta === 0 && tb === 0) return 0;
          if (ta === 0) return 1;
          if (tb === 0) return -1;
          return tb - ta;
        });

      setJobs(sorted);
    } catch (error) {
      console.log(error);
      Alert.alert("Network error", "Could not reach the server.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const onRefresh = () => {
    setRefreshing(true);
    loadJobs();
  };

  const completedCount = useMemo(
    () => jobs.filter((j) => j.status === "Completed").length,
    [jobs]
  );
  const inProgressCount = useMemo(
    () => jobs.filter((j) => j.status === "In Progress").length,
    [jobs]
  );

  const completionRate =
    jobs.length > 0 ? Math.round((completedCount / jobs.length) * 100) : 0;

  // number of jobs per filter chip
  const counts = useMemo(() => {
    const c: Record<string, number> = { All: jobs.length };
    jobs.forEach((j) => {
      c[j.status] = (c[j.status] || 0) + 1;
    });
    return c;
  }, [jobs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((job) => {
      if (statusFilter !== "All" && job.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (job.customerName || "").toLowerCase().includes(q) ||
        (job.service || "").toLowerCase().includes(q)
      );
    });
  }, [jobs, search, statusFilter]);

  const hasFilters = search.length > 0 || statusFilter !== "All";

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("All");
  };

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

  const selectedStyle = selected ? statusStyle(selected.status) : null;

  return (
    <View style={styles.screen}>
      <FlatList
        ref={listRef}
        data={filtered}
        keyExtractor={(item, i) => item.id || String(i)}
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
                  <Ionicons name="briefcase" size={18} color={ORANGE} />
                </View>
                <Text style={styles.heroLabel}>Total jobs</Text>
              </View>

              <Text style={styles.heroValue}>{jobs.length}</Text>

              {/* Completion progress */}
              <View style={styles.progressHead}>
                <Text style={styles.progressLabel}>Completion rate</Text>
                <Text style={styles.progressValue}>{completionRate}%</Text>
              </View>
              <View style={styles.progressTrack}>
                <View
                  style={[styles.progressFill, { width: `${completionRate}%` }]}
                />
              </View>

              <View style={styles.heroDivider} />

              <View style={styles.periodRow}>
                <View style={styles.periodItem}>
                  <View style={styles.periodTop}>
                    <Ionicons name="checkmark-circle" size={16} color={GREEN} />
                    <Text style={[styles.periodValue, { color: GREEN }]}>
                      {completedCount}
                    </Text>
                  </View>
                  <Text style={styles.periodLabel}>Completed</Text>
                </View>

                <View style={[styles.periodItem, styles.periodItemBorder]}>
                  <View style={styles.periodTop}>
                    <Ionicons name="time" size={16} color={AMBER} />
                    <Text style={[styles.periodValue, { color: AMBER }]}>
                      {inProgressCount}
                    </Text>
                  </View>
                  <Text style={styles.periodLabel}>In progress</Text>
                </View>
              </View>
            </View>

            {/* Section header */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Your jobs</Text>
              {hasFilters && (
                <TouchableOpacity onPress={clearFilters} hitSlop={10}>
                  <Text style={styles.resetText}>Reset filters</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Search */}
            <View style={[styles.inputBox, searchFocused && styles.inputBoxFocused]}>
              <Ionicons
                name="search"
                size={18}
                color={searchFocused ? ORANGE : MUTED}
              />
              <TextInput
                style={styles.input}
                placeholder="Search by customer or service"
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

            {/* Status chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipScroll}
              keyboardShouldPersistTaps="handled"
            >
              {STATUS_FILTERS.map((s) => {
                const active = s === statusFilter;
                return (
                  <TouchableOpacity
                    key={s}
                    onPress={() => setStatusFilter(s)}
                    style={[styles.chip, active && styles.chipActive]}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {s === "All" ? "All status" : s}
                    </Text>
                    <View style={[styles.chipCount, active && styles.chipCountActive]}>
                      <Text
                        style={[styles.chipCountText, active && styles.chipCountTextActive]}
                      >
                        {counts[s] || 0}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.resultText}>
              {filtered.length} {filtered.length === 1 ? "job" : "jobs"}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIcon}>
              <Ionicons
                name={jobs.length === 0 ? "file-tray-outline" : "search-outline"}
                size={28}
                color={ORANGE_SOFT}
              />
            </View>
            <Text style={styles.emptyTitle}>
              {jobs.length === 0 ? "No jobs yet" : "Nothing matches"}
            </Text>
            <Text style={styles.empty}>
              {jobs.length === 0
                ? "Jobs you accept will show up here."
                : "Try a different search or status."}
            </Text>
            {jobs.length > 0 && hasFilters && (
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
        renderItem={({ item }) => {
          const st = statusStyle(item.status);
          const isDone = item.status === "Completed";
          return (
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.75}
              onPress={() => setSelected(item)}
            >
              <View style={[styles.cardIcon, { backgroundColor: st.bg }]}>
                <Ionicons name={statusIcon(item.status)} size={20} color={st.fg} />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.service}
                </Text>

                <Text style={styles.cardSub} numberOfLines={1}>
                  {item.customerName || "-"}
                </Text>

                <View style={styles.metaRow}>
                  <Ionicons name="calendar-outline" size={12} color={MUTED} />
                  <Text style={styles.cardMeta}>
                    {isDone ? completedDateText(item) : item.bookingDate || "-"}
                  </Text>
                </View>
              </View>

              <View style={styles.cardRight}>
                <View
                  style={[styles.badge, { backgroundColor: st.bg, borderColor: st.border }]}
                >
                  <Text style={[styles.badgeText, { color: st.fg }]}>{item.status}</Text>
                </View>
                {isDone ? (
                  <Text style={styles.cardAmount}>{rupee(item.technicianEarning)}</Text>
                ) : (
                  <Ionicons name="chevron-forward" size={15} color="#4a4d58" />
                )}
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {/* Job details (bottom sheet) */}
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
              <Text style={styles.sheetTitle}>Job details</Text>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setSelected(null)}
                hitSlop={8}
              >
                <Ionicons name="close" size={18} color={TEXT} />
              </TouchableOpacity>
            </View>

            {selected && selectedStyle && (
              <ScrollView
                contentContainerStyle={styles.sheetBody}
                showsVerticalScrollIndicator={false}
              >
                {/* Summary */}
                <View
                  style={[
                    styles.summaryCard,
                    { backgroundColor: selectedStyle.bg, borderColor: selectedStyle.border },
                  ]}
                >
                  <View style={styles.summaryTop}>
                    <Text style={styles.summaryService} numberOfLines={2}>
                      {selected.service}
                    </Text>
                    <View
                      style={[
                        styles.badge,
                        {
                          backgroundColor: "rgba(0,0,0,0.25)",
                          borderColor: selectedStyle.border,
                        },
                      ]}
                    >
                      <Text style={[styles.badgeText, { color: selectedStyle.fg }]}>
                        {selected.status}
                      </Text>
                    </View>
                  </View>

                  {selected.status === "Completed" && (
                    <>
                      <Text style={styles.summaryLabel}>You earned</Text>
                      <Text style={styles.summaryValue}>
                        {rupee(selected.technicianEarning)}
                      </Text>
                    </>
                  )}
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
                    value={selected.location}
                  />

                  <View style={styles.rowDivider} />

                  <DetailRow
                    icon={
                      selected.status === "Completed"
                        ? "checkmark-done-outline"
                        : "calendar-outline"
                    }
                    label={selected.status === "Completed" ? "Completed on" : "Booking date"}
                    value={
                      selected.status === "Completed"
                        ? completedDateText(selected)
                        : selected.bookingDate
                    }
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
  icon: IconName;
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
    marginBottom: 18,
  },

  progressHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  progressLabel: { color: MUTED, fontSize: 12, fontWeight: "600" },
  progressValue: { color: GREEN, fontSize: 13, fontWeight: "800" },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
  },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: GREEN },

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
    paddingLeft: 16,
  },
  periodTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  periodValue: { fontSize: 22, fontWeight: "800" },
  periodLabel: { color: MUTED, fontSize: 12, fontWeight: "600", marginTop: 4 },

  // Section
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  sectionTitle: { color: TEXT, fontSize: 20, fontWeight: "800" },
  resetText: { color: ORANGE, fontSize: 13, fontWeight: "700" },

  // Search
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
  input: { flex: 1, color: TEXT, paddingVertical: 14, fontSize: 14 },

  // Chips
  chipScroll: { flexGrow: 0, marginBottom: 14 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderColor: BORDER,
    borderWidth: 1,
    backgroundColor: CARD,
    borderRadius: 999,
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 7,
    marginRight: 8,
  },
  chipActive: { backgroundColor: ORANGE, borderColor: ORANGE },
  chipText: { color: MUTED, fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: "#1a0d00", fontWeight: "800" },
  chipCount: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    backgroundColor: "#1d1d25",
    alignItems: "center",
    justifyContent: "center",
  },
  chipCountActive: { backgroundColor: "rgba(0,0,0,0.18)" },
  chipCountText: { color: MUTED, fontSize: 11, fontWeight: "800" },
  chipCountTextActive: { color: "#1a0d00" },

  resultText: {
    color: MUTED,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 12,
    marginLeft: 2,
  },

  // Job cards
  card: {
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
  cardIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { color: TEXT, fontSize: 15, fontWeight: "700" },
  cardSub: { color: "#b4b4be", fontSize: 13, marginTop: 3 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 5 },
  cardMeta: { color: MUTED, fontSize: 12 },
  cardRight: { alignItems: "flex-end", gap: 8 },
  cardAmount: { color: GREEN, fontSize: 17, fontWeight: "800" },

  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 11, fontWeight: "700" },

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

  summaryCard: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 18,
  },
  summaryTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  summaryService: { flex: 1, color: TEXT, fontSize: 17, fontWeight: "800" },
  summaryLabel: { color: MUTED, fontSize: 12, fontWeight: "600", marginTop: 16 },
  summaryValue: {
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