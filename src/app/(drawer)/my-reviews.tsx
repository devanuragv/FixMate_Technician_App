import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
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

/* ------------------------------------------------------------------ */
/* TYPES                                                               */
/* ------------------------------------------------------------------ */
type Review = {
  id: string;
  rating: number;
  text: string;
  name: string;
  service: string;
  time: number; // ms, 0 when unknown
};

type StarFilter = "All" | 1 | 2 | 3 | 4 | 5;

const STAR_FILTERS: StarFilter[] = ["All", 5, 4, 3, 2, 1];

/* ------------------------------------------------------------------ */
/* HELPERS                                                             */
/* ------------------------------------------------------------------ */
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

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

const displayDate = (ms: number) => {
  if (!ms) return "";
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

const initialsOf = (name: string) =>
  (name || "C")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "C";

// the API can name these fields differently, so read a few common ones
const normalize = (r: any, i: number): Review => ({
  id: String(r.id || r._id || r.bookingId || i),
  rating: Math.max(0, Math.min(5, Number(r.rating) || 0)),
  text: String(r.comment ?? r.feedback ?? r.review ?? r.message ?? "").trim(),
  name: String(r.customerName ?? r.userName ?? r.name ?? "Customer"),
  service: String(r.service ?? r.serviceType ?? ""),
  time: toDate(r.createdAt ?? r.date ?? r.reviewedAt)?.getTime() ?? 0,
});

/* ------------------------------------------------------------------ */
/* STARS                                                               */
/* ------------------------------------------------------------------ */
const Stars = ({ value, size = 16 }: { value: number; size?: number }) => (
  <View style={styles.starRow}>
    {[1, 2, 3, 4, 5].map((n) => {
      const name =
        value >= n ? "star" : value >= n - 0.5 ? "star-half" : "star-outline";
      return (
        <Ionicons
          key={n}
          name={name}
          size={size}
          color={value >= n - 0.5 ? AMBER : "#3a3a44"}
        />
      );
    })}
  </View>
);

/* ------------------------------------------------------------------ */
/* SCREEN                                                              */
/* ------------------------------------------------------------------ */
export default function MyReviews() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [starFilter, setStarFilter] = useState<StarFilter>("All");

  // always start at the top: reset the scroll when the screen is opened and when it is left
  const listRef = useRef<FlatList<Review>>(null);
  useFocusEffect(
    useCallback(() => {
      const toTop = () => listRef.current?.scrollToOffset({ offset: 0, animated: false });
      toTop();
      return toTop;
    }, [])
  );

  const loadReviews = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem("technicianToken");
      const techRaw = await AsyncStorage.getItem("technician");
      const technician = techRaw ? JSON.parse(techRaw) : null;

      if (!token || !technician) {
        Alert.alert("Session expired", "Please log in again.");
        return;
      }

      const res = await fetch(`${API_URL}/api/technician/reviews/${technician.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();

      if (!data.success) {
        Alert.alert("Error", data.message || "Could not load your ratings.");
        return;
      }

      // newest first
      const list: Review[] = (data.reviews || [])
        .map(normalize)
        .sort((a: Review, b: Review) => b.time - a.time);

      setReviews(list);
    } catch (error) {
      console.log(error);
      Alert.alert("Network error", "Could not reach the server.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const onRefresh = () => {
    setRefreshing(true);
    loadReviews();
  };

  // average + how many reviews per star
  const stats = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    reviews.forEach((r) => {
      const star = Math.round(r.rating);
      if (star >= 1 && star <= 5) counts[star] += 1;
      sum += r.rating;
    });
    const total = reviews.length;
    return {
      counts,
      total,
      avg: total > 0 ? sum / total : 0,
      withText: reviews.filter((r) => r.text.length > 0).length,
    };
  }, [reviews]);

  const filtered = useMemo(
    () =>
      starFilter === "All"
        ? reviews
        : reviews.filter((r) => Math.round(r.rating) === starFilter),
    [reviews, starFilter]
  );

  const chipCount = (f: StarFilter) => (f === "All" ? stats.total : stats.counts[f] || 0);

  if (loading) {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator size="large" color={ORANGE} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        ref={listRef}
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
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
            {/* Hero: average rating */}
            <View style={styles.hero}>
              <View style={styles.heroGlowLarge} />

              <View style={styles.heroTop}>
                <View style={styles.heroIcon}>
                  <Ionicons name="star" size={18} color={ORANGE} />
                </View>
                <Text style={styles.heroLabel}>Average rating</Text>
              </View>

              <View style={styles.heroValueRow}>
                <Text style={styles.heroValue}>
                  {stats.total > 0 ? stats.avg.toFixed(1) : "-"}
                </Text>
                <Text style={styles.heroOutOf}>/ 5</Text>
              </View>

              <Stars value={stats.avg} size={20} />
              <Text style={styles.heroNote}>
                {stats.total > 0
                  ? `Based on ${stats.total} ${stats.total === 1 ? "rating" : "ratings"}`
                  : "No ratings yet"}
              </Text>

              <View style={styles.heroDivider} />

              {/* Rating breakdown */}
              {[5, 4, 3, 2, 1].map((star) => {
                const count = stats.counts[star] || 0;
                const pct = stats.total > 0 ? (count / stats.total) * 100 : 0;
                return (
                  <View key={star} style={styles.barRow}>
                    <Text style={styles.barStar}>{star}</Text>
                    <Ionicons name="star" size={12} color={AMBER} />
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${pct}%` }]} />
                    </View>
                    <Text style={styles.barCount}>{count}</Text>
                  </View>
                );
              })}
            </View>

            {/* Section header */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Customer feedback</Text>
              {starFilter !== "All" && (
                <TouchableOpacity onPress={() => setStarFilter("All")} hitSlop={10}>
                  <Text style={styles.resetText}>Show all</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Star chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipScroll}
            >
              {STAR_FILTERS.map((f) => {
                const active = f === starFilter;
                return (
                  <TouchableOpacity
                    key={String(f)}
                    onPress={() => setStarFilter(f)}
                    style={[styles.chip, active && styles.chipActive]}
                    activeOpacity={0.8}
                  >
                    {f !== "All" && (
                      <Ionicons name="star" size={13} color={active ? "#1a0d00" : AMBER} />
                    )}
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {f === "All" ? "All ratings" : `${f} star${f === 1 ? "" : "s"}`}
                    </Text>
                    <View style={[styles.chipCount, active && styles.chipCountActive]}>
                      <Text
                        style={[styles.chipCountText, active && styles.chipCountTextActive]}
                      >
                        {chipCount(f)}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.resultText}>
              {filtered.length} {filtered.length === 1 ? "review" : "reviews"}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIcon}>
              <Ionicons
                name={reviews.length === 0 ? "chatbubbles-outline" : "search-outline"}
                size={28}
                color={ORANGE_SOFT}
              />
            </View>
            <Text style={styles.emptyTitle}>
              {reviews.length === 0 ? "No ratings yet" : "Nothing matches"}
            </Text>
            <Text style={styles.empty}>
              {reviews.length === 0
                ? "When customers rate your work, their feedback will show up here."
                : "No reviews with this rating. Try another one."}
            </Text>
            {reviews.length > 0 && (
              <TouchableOpacity
                style={styles.emptyBtn}
                onPress={() => setStarFilter("All")}
                activeOpacity={0.85}
              >
                <Text style={styles.emptyBtnText}>Show all ratings</Text>
              </TouchableOpacity>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initialsOf(item.name)}</Text>
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.cardName} numberOfLines={1}>
                  {item.name}
                </Text>
                <View style={styles.cardSubRow}>
                  <Stars value={item.rating} size={14} />
                  {!!item.time && (
                    <Text style={styles.cardDate}>{displayDate(item.time)}</Text>
                  )}
                </View>
              </View>

              <View style={styles.scorePill}>
                <Ionicons name="star" size={12} color={AMBER} />
                <Text style={styles.scoreText}>{item.rating.toFixed(1)}</Text>
              </View>
            </View>

            {item.text ? (
              <Text style={styles.cardText}>{item.text}</Text>
            ) : (
              <Text style={styles.cardNoText}>No written feedback</Text>
            )}

            {!!item.service && (
              <View style={styles.servicePill}>
                <Ionicons name="construct-outline" size={12} color={ORANGE_SOFT} />
                <Text style={styles.serviceText}>{item.service}</Text>
              </View>
            )}
          </View>
        )}
      />
    </View>
  );
}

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
  heroValueRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    marginTop: 14,
    marginBottom: 8,
  },
  heroValue: {
    color: TEXT,
    fontSize: 52,
    fontWeight: "800",
    letterSpacing: -1,
    lineHeight: 58,
  },
  heroOutOf: { color: MUTED, fontSize: 18, fontWeight: "700", marginBottom: 8 },
  heroNote: { color: MUTED, fontSize: 13, fontWeight: "600", marginTop: 10 },
  heroDivider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.07)",
    marginTop: 18,
    marginBottom: 14,
  },

  // Breakdown bars
  barRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 9 },
  barStar: { color: MUTED, fontSize: 12, fontWeight: "700", width: 10, textAlign: "right" },
  barTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
  },
  barFill: { height: 8, borderRadius: 4, backgroundColor: ORANGE },
  barCount: { color: MUTED, fontSize: 12, fontWeight: "700", width: 26, textAlign: "right" },

  // Stars
  starRow: { flexDirection: "row", gap: 2 },

  // Section
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  sectionTitle: { color: TEXT, fontSize: 20, fontWeight: "800" },
  resetText: { color: ORANGE, fontSize: 13, fontWeight: "700" },

  // Chips
  chipScroll: { flexGrow: 0, marginBottom: 14 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderColor: BORDER,
    borderWidth: 1,
    backgroundColor: CARD,
    borderRadius: 999,
    paddingLeft: 14,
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

  // Review cards
  card: {
    backgroundColor: CARD,
    borderColor: HAIRLINE,
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    marginBottom: 10,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: "rgba(255,122,0,0.12)",
    borderColor: "rgba(255,122,0,0.25)",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: ORANGE_SOFT, fontSize: 15, fontWeight: "800" },
  cardName: { color: TEXT, fontSize: 15, fontWeight: "700" },
  cardSubRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
  cardDate: { color: MUTED, fontSize: 12 },
  scorePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(251,191,36,0.10)",
    borderColor: "rgba(251,191,36,0.25)",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  scoreText: { color: AMBER, fontSize: 13, fontWeight: "800" },
  cardText: {
    color: "#d6d7dd",
    fontSize: 14,
    lineHeight: 21,
    marginTop: 14,
  },
  cardNoText: { color: MUTED, fontSize: 13, fontStyle: "italic", marginTop: 14 },
  servicePill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    marginTop: 14,
    backgroundColor: "rgba(255,122,0,0.10)",
    borderColor: "rgba(255,122,0,0.25)",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  serviceText: { color: ORANGE_SOFT, fontSize: 12, fontWeight: "700" },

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
});