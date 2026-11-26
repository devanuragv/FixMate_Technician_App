import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Drawer, DrawerContentComponentProps } from 'expo-router/drawer';
import { Redirect, usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors } from '../../../constants/theme';
import { useAvailability } from '../../context/availability';
import { NotificationsProvider, useNotifications } from '../../context/notifications';

// Logo file: put fixmate-logo.jpeg in  <project root>/assets/images/
const LOGO = require('../../../assets/images/fixmate-logo.jpeg');
const LOGO_WIDTH = 140; // 👈 change this to resize the logo
const LOGO_RATIO = 900 / 154; // width / height of the logo

// Local server (must end with /api)
import { API_URL } from '../../../constants/server';
// Same keys as the web version (localStorage)
const TOKEN_KEY = 'technicianToken';
const TECH_KEY = 'technician';

type Technician = {
  id: string;
  name: string;
  serviceType?: string;
  profilePhotoUrl?: string | null;
  topRated?: boolean;
  [k: string]: any;
};

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type MenuItem = { route: string; label: string; icon: IconName; iconActive: IconName; badge?: number };

// route = file name inside (drawer)/
const MAIN_MENU: MenuItem[] = [
  { route: 'dashboard', label: 'Dashboard', icon: 'grid-outline', iconActive: 'grid' },
  { route: 'new-requests', label: 'New Requests', icon: 'briefcase-outline', iconActive: 'briefcase' },
  { route: 'earnings', label: 'Earnings', icon: 'wallet-outline', iconActive: 'wallet' },
  { route: 'job-history', label: 'Work History', icon: 'time-outline', iconActive: 'time' },
  { route: 'notifications', label: 'Notifications', icon: 'notifications-outline', iconActive: 'notifications' },
  { route: 'my-reviews', label: 'Ratings & Feedback', icon: 'star-outline', iconActive: 'star' },
];

const ACCOUNT_MENU: MenuItem[] = [
  { route: 'my-profile', label: 'My Profile', icon: 'person-outline', iconActive: 'person' },
  { route: 'change-password', label: 'Change Password', icon: 'lock-closed-outline', iconActive: 'lock-closed' },
  { route: 'support', label: 'Help & Support', icon: 'help-buoy-outline', iconActive: 'help-buoy' },
];

/* ------------------------------------------------------------------ */
/*  Modern animated toggle (no extra dependency)                       */
/* ------------------------------------------------------------------ */
const T_W = 64;
const T_H = 32;
const T_PAD = 3;
const T_KNOB = T_H - T_PAD * 2;

function ModernToggle({
  value,
  onValueChange,
}: {
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  const anim = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(anim, {
      toValue: value ? 1 : 0,
      useNativeDriver: true,
      friction: 8,
      tension: 120,
    }).start();
  }, [value, anim]);

  const translateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, T_W - T_KNOB - T_PAD * 2],
    extrapolate: 'clamp',
  });
  const onOpacity = anim.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  const offOpacity = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0], extrapolate: 'clamp' });
  const knobScale = anim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.12, 1] });

  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel="Availability"
      hitSlop={8}
    >
      <View style={toggle.track}>
        {/* ON background (green fades in over the red OFF track) */}
        <Animated.View style={[StyleSheet.absoluteFill, toggle.trackOn, { opacity: onOpacity }]} />

        {/* Labels */}
        <Animated.Text style={[toggle.label, toggle.labelOn, { opacity: onOpacity }]}>ON</Animated.Text>
        <Animated.Text style={[toggle.label, toggle.labelOff, { opacity: offOpacity }]}>OFF</Animated.Text>

        {/* Knob */}
        <Animated.View style={[toggle.knob, { transform: [{ translateX }, { scale: knobScale }] }]}>
          <Ionicons
            name={value ? 'flash' : 'moon'}
            size={13}
            color={value ? colors.primary : colors.danger}
          />
        </Animated.View>
      </View>
    </Pressable>
  );
}

const toggle = StyleSheet.create({
  track: {
    width: T_W,
    height: T_H,
    borderRadius: T_H / 2,
    padding: T_PAD,
    justifyContent: 'center',
    backgroundColor: colors.danger, // red when OFF
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  trackOn: { backgroundColor: colors.success },
  label: { position: 'absolute', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  labelOn: { left: 11, color: '#fff' },
  labelOff: { right: 10, color: '#fff' },
  knob: {
    width: T_KNOB,
    height: T_KNOB,
    borderRadius: T_KNOB / 2,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
      android: { elevation: 3 },
    }),
  },
});

/* ------------------------------------------------------------------ */
/*  "New notification" banner (slides in from the top)                 */
/* ------------------------------------------------------------------ */
const BANNER_VISIBLE_MS = 6000;

function NewNotificationBanner() {
  const { latestNew, dismissNew, markRead } = useNotifications();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const slide = useRef(new Animated.Value(-160)).current;
  const [shown, setShown] = useState<typeof latestNew>(null);

  useEffect(() => {
    if (!latestNew) return;

    setShown(latestNew);
    slide.setValue(-160);

    Animated.spring(slide, {
      toValue: 0,
      useNativeDriver: true,
      friction: 9,
      tension: 80,
    }).start();

    const timer = setTimeout(hide, BANNER_VISIBLE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestNew?.id]);

  function hide() {
    Animated.timing(slide, {
      toValue: -160,
      duration: 220,
      useNativeDriver: true,
    }).start(() => {
      setShown(null);
      dismissNew();
    });
  }

  if (!shown) return null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.bannerWrap, { top: insets.top + 8, transform: [{ translateY: slide }] }]}
    >
      <Pressable
        style={styles.banner}
        onPress={() => {
          markRead(shown.id);
          hide();
          router.navigate('/notifications' as any);
        }}
      >
        <View style={styles.bannerIcon}>
          <Ionicons name="notifications" size={18} color="#fff" />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.bannerLabel}>New notification</Text>
          <Text style={styles.bannerTitle} numberOfLines={1}>
            {shown.title}
          </Text>
          <Text style={styles.bannerMsg} numberOfLines={2}>
            {shown.message}
          </Text>
        </View>

        <Pressable onPress={hide} hitSlop={10}>
          <Ionicons name="close" size={18} color="#8f929d" />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/*  Drawer content                                                     */
/* ------------------------------------------------------------------ */
function SectionLabel({ children }: { children: string }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

function DrawerContent({
  technician: initialTech,
  navigation,
  state,
}: {
  technician: Technician;
  navigation: DrawerContentComponentProps['navigation'];
  state: DrawerContentComponentProps['state'];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { online, setOnline } = useAvailability();
  const { unreadCount } = useNotifications();

  // local copy that refreshes from storage whenever the drawer opens
  const [technician, setTech] = useState<Technician>(initialTech);
  const [photoKey, setPhotoKey] = useState(0);
  const lastPhoto = useRef(initialTech.profilePhotoUrl);
  // drawer is open when its entry is in the navigation history
  const drawerStatus = state?.history?.some((h: any) => h.type === 'drawer') ? 'open' : 'closed';

  useEffect(() => {
    setTech(initialTech);
  }, [initialTech]);

  useEffect(() => {
    if (drawerStatus !== 'open') return;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(TECH_KEY);
        if (!saved) return;
        const parsed: Technician = JSON.parse(saved);
        if (parsed.profilePhotoUrl !== lastPhoto.current) {
          lastPhoto.current = parsed.profilePhotoUrl;
          setPhotoKey(Date.now()); // forces the Image to reload
        }
        setTech((prev) => ({ ...prev, ...parsed }));
      } catch {}
    })();
  }, [drawerStatus]);

  const rawPhoto = technician.profilePhotoUrl || null;
  const baseUrl = rawPhoto
    ? rawPhoto.startsWith('http')
      ? rawPhoto
      : `${API_URL.replace(/\/api\/?$/, '')}${rawPhoto}`
    : null;
  const avatarUrl =
    baseUrl && photoKey ? `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}v=${photoKey}` : baseUrl;

  const initials = (technician.name || 'T')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

  const doLogout = async () => {
    await AsyncStorage.multiRemove([TOKEN_KEY, TECH_KEY]);
    router.replace('/login');
  };

  const confirmLogout = () =>
    Alert.alert('Log out?', 'You will need to sign in again to receive new requests.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: doLogout },
    ]);

  const go = (route: string) => {
    navigation.closeDrawer();
    router.navigate(`/${route}` as any);
  };

  const renderItems = (items: MenuItem[]) =>
    items.map((item) => {
      const active = pathname === `/${item.route}`;
      const badge = item.route === 'notifications' ? unreadCount : item.badge;

      return (
        <Pressable
          key={item.route}
          onPress={() => go(item.route)}
          android_ripple={{ color: 'rgba(255,255,255,0.06)' }}
          style={({ pressed }) => [styles.item, active && styles.itemActive, pressed && !active && styles.itemPressed]}
        >
          {active && <View style={styles.activeBar} />}
          <View style={[styles.iconBox, active && styles.iconBoxActive]}>
            <Ionicons
              name={active ? item.iconActive : item.icon}
              size={18}
              color={active ? '#fff' : '#9a9da9'}
            />
          </View>
          <Text style={[styles.itemText, active && styles.itemTextActive]}>{item.label}</Text>
          {!!badge && (
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{badge > 99 ? '99+' : badge}</Text>
            </View>
          )}
          {!active && !badge && <Ionicons name="chevron-forward" size={15} color="#4a4d58" />}
        </Pressable>
      );
    });

  return (
    <View style={[styles.container, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 14 }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
        {/* Logo */}
        <View style={styles.logoWrap}>
          <Image
            source={LOGO}
            style={{ width: LOGO_WIDTH, height: LOGO_WIDTH / LOGO_RATIO }}
            resizeMode="contain"
          />
        </View>

        {/* Profile card */}
        <View style={styles.profileCard}>
          <View style={styles.avatarWrap}>
            <View style={[styles.avatarRing, { borderColor: online ? colors.success : colors.danger }]}>
              <View style={styles.avatar}>
                {avatarUrl ? (
                  <Image key={avatarUrl} source={{ uri: avatarUrl }} style={styles.avatarImg} />
                ) : (
                  <Text style={styles.avatarInitials}>{initials}</Text>
                )}
              </View>
            </View>
            <View style={[styles.presence, { backgroundColor: online ? colors.success : colors.danger }]} />
          </View>

          <View style={styles.profileInfo}>
            <Text style={styles.name} numberOfLines={1}>
              {technician.name}
            </Text>
            <Text style={styles.service} numberOfLines={1}>
              {technician.serviceType || 'Technician'}
            </Text>
            {technician.topRated && (
              <View style={styles.badge}>
                <Ionicons name="trophy" size={11} color="#ffbd66" />
                <Text style={styles.badgeText}>Top rated</Text>
              </View>
            )}
          </View>
        </View>

        {/* Availability */}
        <View style={[styles.status, online ? styles.statusOnline : styles.statusOffline]}>
          <View
            style={[
              styles.statusIcon,
              { backgroundColor: online ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)' },
            ]}
          >
            <Ionicons
              name={online ? 'radio' : 'radio-outline'}
              size={18}
              color={online ? colors.success : colors.danger}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.statusTitle}>{online ? 'You’re available' : 'You’re offline'}</Text>
            <Text style={styles.statusSub} numberOfLines={1}>
              {online ? 'Receiving new requests' : 'Turn on to get requests'}
            </Text>
          </View>
          <ModernToggle value={online} onValueChange={setOnline} />
        </View>

        {/* Main menu */}
        <SectionLabel>Work</SectionLabel>
        <View style={styles.menu}>{renderItems(MAIN_MENU)}</View>

        {/* Account menu */}
        <SectionLabel>Account</SectionLabel>
        <View style={styles.menu}>{renderItems(ACCOUNT_MENU)}</View>
      </ScrollView>

      {/* Footer */}
      <Pressable
        style={({ pressed }) => [styles.logout, pressed && { opacity: 0.8 }]}
        onPress={confirmLogout}
      >
        <Ionicons name="log-out-outline" size={18} color={colors.danger} />
        <Text style={styles.logoutText}>Log out</Text>
      </Pressable>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/*  Drawer shell (inside the notifications provider)                   */
/* ------------------------------------------------------------------ */
function DrawerShell({ technician }: { technician: Technician }) {
  const { unreadCount } = useNotifications();

  return (
    <View style={{ flex: 1 }}>
      <Drawer
        drawerContent={(props) => (
          <DrawerContent technician={technician} navigation={props.navigation} state={props.state} />
        )}
        screenOptions={({ navigation }) => ({
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: '700' },
          headerShadowVisible: false,
          sceneStyle: { backgroundColor: colors.bg },
          drawerStyle: { backgroundColor: colors.surface, width: 310 },
          drawerType: 'front',
          overlayColor: 'rgba(0,0,0,0.65)',
          swipeEdgeWidth: 60,

          // Menu button with an unread dot
          headerLeft: () => (
            <Pressable
              onPress={() => navigation.toggleDrawer()}
              hitSlop={10}
              style={styles.menuBtn}
              accessibilityLabel="Open menu"
            >
              <Ionicons name="menu" size={26} color={colors.text} />
              {unreadCount > 0 && (
                <View style={styles.menuDot}>
                  {unreadCount > 1 && (
                    <Text style={styles.menuDotText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                  )}
                </View>
              )}
            </Pressable>
          ),
        })}
      >
        <Drawer.Screen name="dashboard" options={{ title: 'Dashboard' }} />
        <Drawer.Screen name="new-requests" options={{ title: 'New Requests' }} />
        <Drawer.Screen name="earnings" options={{ title: 'Earnings' }} />
        <Drawer.Screen name="job-history" options={{ title: 'Work History' }} />
        <Drawer.Screen name="my-reviews" options={{ title: 'Ratings & Feedback' }} />
        <Drawer.Screen name="my-profile" options={{ title: 'My Profile' }} />
        <Drawer.Screen name="change-password" options={{ title: 'Change Password' }} />
        <Drawer.Screen name="support" options={{ title: 'Help & Support' }} />
        <Drawer.Screen name="notifications" options={{ title: 'Notifications' }} />
      </Drawer>

      <NewNotificationBanner />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/*  Layout                                                             */
/* ------------------------------------------------------------------ */
export default function DrawerLayout() {
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [technician, setTechnician] = useState<Technician | null>(null);

  // Refresh latest profile in the background (never blocks the screen)
  const refreshProfile = async (parsed: Technician, t: string) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(`${API_URL}/technician/profile/${parsed.id}`, {
        headers: { Authorization: `Bearer ${t}` },
        signal: ctrl.signal,
      });
      const data = await res.json();
      if (res.ok && data.success && data.technician) {
        const merged = { ...parsed, ...data.technician };
        setTechnician(merged);
        await AsyncStorage.setItem(TECH_KEY, JSON.stringify(merged));
      }
    } catch {
      // offline / timeout: keep the saved profile
    } finally {
      clearTimeout(timer);
    }
  };

  // Load the saved login session
  useEffect(() => {
    (async () => {
      try {
        const [t, tech] = await Promise.all([
          AsyncStorage.getItem(TOKEN_KEY),
          AsyncStorage.getItem(TECH_KEY),
        ]);
        if (t && tech) {
          const parsed: Technician = JSON.parse(tech);
          setToken(t);
          setTechnician(parsed);
          refreshProfile(parsed, t); // not awaited on purpose
        }
      } catch {}
      setLoading(false);
    })();
  }, []);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!token || !technician) return <Redirect href="/login" />;

  return (
    <NotificationsProvider>
      <DrawerShell technician={technician} />
    </NotificationsProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16, backgroundColor: colors.surface },

  // Header menu button + unread dot
  menuBtn: { marginLeft: 16, padding: 2 },
  menuDot: {
    position: 'absolute',
    top: -3,
    right: -5,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  menuDotText: { color: '#fff', fontSize: 9, fontWeight: '800' },

  // New notification banner
  bannerWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 100,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#17171d',
    borderWidth: 1,
    borderColor: 'rgba(255,113,0,0.45)',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
      android: { elevation: 10 },
    }),
  },
  bannerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  bannerLabel: { color: colors.primary, fontSize: 11, fontWeight: '700' },
  bannerTitle: { color: colors.text, fontSize: 14, fontWeight: '700', marginTop: 2 },
  bannerMsg: { color: '#aeb1bb', fontSize: 12, marginTop: 2, lineHeight: 17 },

  // Logo image
  logoWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    marginBottom: 2,
    marginTop: 12,
  },

  // Profile
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    marginBottom: 12,
    borderRadius: 18,
    backgroundColor: '#14141a',
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatarWrap: { width: 68, height: 68 },
  avatarRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    padding: 3,
  },
  avatar: {
    flex: 1,
    borderRadius: 30,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarInitials: { color: '#fff', fontSize: 22, fontWeight: '800' },
  presence: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 3,
    borderColor: '#14141a',
  },
  profileInfo: { flex: 1, gap: 3 },
  name: { color: colors.text, fontSize: 17, fontWeight: '700' },
  service: { color: colors.textMuted, fontSize: 13, fontWeight: '500', textTransform: 'capitalize' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    marginTop: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,113,0,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,113,0,0.25)',
  },
  badgeText: { color: '#ffbd66', fontSize: 11, fontWeight: '700' },

  // Availability
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    marginBottom: 6,
    borderRadius: 16,
    backgroundColor: '#101015',
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusOnline: { borderColor: 'rgba(34,197,94,0.30)' },
  statusOffline: { borderColor: 'rgba(239,68,68,0.35)' },
  statusIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  statusSub: { color: colors.textMuted, fontSize: 11.5, marginTop: 2 },

  // Menu
  sectionLabel: {
    color: '#6b6e7a',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 18,
    marginBottom: 8,
    marginLeft: 6,
  },
  menu: { gap: 4 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },
  itemActive: { backgroundColor: 'rgba(255,113,0,0.12)' },
  itemPressed: { backgroundColor: 'rgba(255,255,255,0.04)' },
  activeBar: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: colors.primary,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1a1a21',
  },
  iconBoxActive: { backgroundColor: colors.primary },
  itemText: { flex: 1, color: '#aeb1bb', fontSize: 14.5, fontWeight: '600' },
  itemTextActive: { color: colors.text, fontWeight: '700' },
  countBadge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  countBadgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },

  // Logout
  logout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  logoutText: { color: colors.danger, fontSize: 14, fontWeight: '700' },
});