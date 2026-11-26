import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Easing,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/* =========================================================
   CONFIG — edit these to match your router folders
========================================================= */

import { API_URL } from '../constants/server';
export { API_URL };

export const ROUTES = {
  login: '/login',
  dashboard: '/dashboard',
} as const;

/* =========================================================
   PALETTE — same as technician-login.css
========================================================= */

export const C = {
  BG: '#0b0b0f',
  PANEL: 'rgba(18, 18, 24, 0.96)',
  INPUT_BG: '#0d0d12',
  ORANGE: '#ff7100',
  ORANGE_LIGHT: '#ff8a1f',
  TEXT: '#ffffff',
  MUTED: '#8f929d',
  BORDER: '#282830',
  SUCCESS: '#18c98b',
  DANGER: '#FF5A5F',
  WARNING: '#ffc107',
};

const SKIN = '#f5a77f';
const SKIN_SHADE = '#dc8867';
const HAIR = '#201917';
const NAVY = '#171b27';
const BELT = '#79502f';
const BUCKLE = '#d59b56';

/* =========================================================
   TOAST
========================================================= */

export type ToastKind = 'success' | 'error' | 'warning';

export function useToast() {
  const [toast, setToast] = useState<{ visible: boolean; message: string; kind: ToastKind }>({
    visible: false,
    message: '',
    kind: 'success',
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, kind: ToastKind = 'success') => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ visible: true, message, kind });
    timer.current = setTimeout(() => setToast((p) => ({ ...p, visible: false })), 3000);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return { toast, showToast };
}

export function InAppToast({
  visible,
  message,
  kind,
}: {
  visible: boolean;
  message: string;
  kind: ToastKind;
}) {
  const translateY = useRef(new Animated.Value(-24)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(translateY, {
        toValue: visible ? 0 : -24,
        useNativeDriver: true,
        speed: 16,
        bounciness: 8,
      }),
      Animated.timing(opacity, { toValue: visible ? 1 : 0, duration: 170, useNativeDriver: true }),
    ]).start();
  }, [visible, translateY, opacity]);

  const color = kind === 'success' ? C.SUCCESS : kind === 'warning' ? C.WARNING : C.DANGER;
  const icon =
    kind === 'success' ? 'checkmark-circle' : kind === 'warning' ? 'warning' : 'alert-circle';

  return (
    <Animated.View
      pointerEvents="none"
      style={[t.wrap, { opacity, transform: [{ translateY }] }]}
    >
      <View style={[t.card, { borderColor: color + '59' }]}>
        <View style={[t.chip, { backgroundColor: color + '24' }]}>
          <Ionicons name={icon as any} size={18} color={color} />
        </View>
        <Text style={t.text}>{message}</Text>
      </View>
    </Animated.View>
  );
}

const t = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 56 : 28,
    left: 16,
    right: 16,
    zIndex: 50,
    alignItems: 'center',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    maxWidth: 420,
    backgroundColor: 'rgba(17,17,22,0.97)',
    borderRadius: 14,
    borderWidth: 1.2,
    paddingVertical: 12,
    paddingHorizontal: 14,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  chip: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, color: '#f5f5f5', fontSize: 13, lineHeight: 18 },
});

/* =========================================================
   FIELD
========================================================= */

export function AuthField({
  icon,
  value,
  onChangeText,
  placeholder,
  secure,
  keyboardType,
  maxLength,
  autoCapitalize = 'none',
}: {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  secure?: boolean;
  keyboardType?: any;
  maxLength?: number;
  autoCapitalize?: 'none' | 'words' | 'sentences';
}) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);

  return (
    <View style={[f.wrap, focused && f.wrapFocused]}>
      <Ionicons name={icon} size={16} color={C.MUTED} />
      <TextInput
        style={f.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#656873"
        secureTextEntry={secure && !visible}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        keyboardType={keyboardType}
        maxLength={maxLength}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {secure && (
        <TouchableOpacity onPress={() => setVisible((v) => !v)} hitSlop={10} style={{ padding: 4 }}>
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={17} color={C.MUTED} />
        </TouchableOpacity>
      )}
    </View>
  );
}

export const f = StyleSheet.create({
  wrap: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    backgroundColor: C.INPUT_BG,
    borderWidth: 1,
    borderColor: C.BORDER,
    borderRadius: 13,
  },
  wrapFocused: { borderColor: C.ORANGE },
  input: { flex: 1, color: C.TEXT, fontSize: 14 },
});

/* =========================================================
   HANDYMAN — same animated model as the customer login,
   plus the technician toolbox on the belt. Cropped at the
   belt; the auth card attaches directly beneath it.
========================================================= */

export function HandymanCharacter() {
  const float = useRef(new Animated.Value(0)).current;
  const arm = useRef(new Animated.Value(0)).current;
  const hand = useRef(new Animated.Value(0)).current;
  const blink = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const ease = Easing.inOut(Easing.ease);
    const seq = (v: Animated.Value, vals: [number, number][]) =>
      Animated.loop(
        Animated.sequence(
          vals.map(([toValue, duration]) =>
            Animated.timing(v, { toValue, duration, easing: ease, useNativeDriver: true }),
          ),
        ),
      );

    const floatLoop = seq(float, [
      [1, 2000],
      [0, 2000],
    ]);
    const wave: [number, number][] = [
      [0, 720],
      [1, 480],
      [2, 480],
      [1, 480],
      [2, 560],
      [0, 560],
      [0, 720],
    ];
    const armLoop = seq(arm, wave);
    const handLoop = seq(hand, wave);
    const blinkLoop = Animated.loop(
      Animated.sequence([
        Animated.delay(3200),
        Animated.timing(blink, { toValue: 1, duration: 180, easing: ease, useNativeDriver: true }),
        Animated.delay(160),
        Animated.timing(blink, { toValue: 0, duration: 180, easing: ease, useNativeDriver: true }),
        Animated.delay(4200),
      ]),
    );

    floatLoop.start();
    armLoop.start();
    handLoop.start();
    blinkLoop.start();
    return () => {
      floatLoop.stop();
      armLoop.stop();
      handLoop.stop();
      blinkLoop.stop();
    };
  }, [float, arm, hand, blink]);

  const floatY = float.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });
  const armRotate = arm.interpolate({ inputRange: [0, 1, 2], outputRange: ['72deg', '8deg', '-8deg'] });
  const handRotate = hand.interpolate({ inputRange: [0, 1, 2], outputRange: ['-8deg', '18deg', '-18deg'] });
  const eyelidY = blink.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] });

  return (
    <View style={ch.wrap} pointerEvents="none">
      <View style={ch.glowOuter} />
      <View style={ch.glowInner} />

      <Animated.View style={[ch.body_container, { transform: [{ translateY: floatY }] }]}>
        {/* helmet */}
        <View style={ch.helmet}>
          <View style={ch.helmetBrim} />
          <View style={ch.helmetLogo}>
            <Text style={ch.helmetLogoText}>🔧</Text>
          </View>
        </View>

        {/* head */}
        <View style={ch.head}>
          <View style={ch.hair} />
          <View style={[ch.eyebrow, ch.eyebrowLeft]} />
          <View style={[ch.eyebrow, ch.eyebrowRight]} />
          <View style={[ch.eye, ch.eyeLeft]}>
            <Animated.View style={[ch.eyelid, { transform: [{ translateY: eyelidY }] }]} />
          </View>
          <View style={[ch.eye, ch.eyeRight]}>
            <Animated.View style={[ch.eyelid, { transform: [{ translateY: eyelidY }] }]} />
          </View>
          <View style={ch.nose} />
          <View style={ch.smileLine} />
        </View>

        {/* torso */}
        <View style={ch.torso}>
          <View style={[ch.suspender, ch.suspenderLeft]} />
          <View style={[ch.suspender, ch.suspenderRight]} />
          <View style={[ch.suspenderButton, ch.buttonLeft]} />
          <View style={[ch.suspenderButton, ch.buttonRight]} />
          <Text style={ch.shirtLogo}>
            FIX<Text style={{ color: C.ORANGE }}>MATE</Text>
          </Text>
        </View>

        {/* static arm + hand */}
        <View style={ch.leftArm}>
          <View style={ch.normalHand} />
        </View>

        {/* waving arm */}
        <Animated.View style={[ch.waveArm, { transform: [{ rotate: armRotate }] }]}>
          <Animated.View style={[ch.waveHand, { transform: [{ rotate: handRotate }] }]}>
            <View style={ch.palm} />
            <View style={[ch.finger, ch.finger1]} />
            <View style={[ch.finger, ch.finger2]} />
            <View style={[ch.finger, ch.finger3]} />
            <View style={[ch.finger, ch.finger4]} />
            <View style={[ch.finger, ch.finger5]} />
          </Animated.View>
        </Animated.View>

        {/* belt + technician toolbox */}
        <View style={ch.toolBelt}>
          <View style={ch.beltBuckle} />
        </View>
        <View style={ch.toolBox}>
          <Text style={{ fontSize: 14 }}>🔧</Text>
        </View>
      </Animated.View>
    </View>
  );
}

const ch = StyleSheet.create({
  wrap: {
    width: '100%',
    height: 260,
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginTop: 26,
    marginBottom: 8,
  },
  glowOuter: {
    position: 'absolute',
    top: 8,
    left: '50%',
    marginLeft: -115,
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: 'rgba(255,113,0,0.05)',
  },
  glowInner: {
    position: 'absolute',
    top: 34,
    left: '50%',
    marginLeft: -78,
    width: 156,
    height: 156,
    borderRadius: 78,
    backgroundColor: 'rgba(255,113,0,0.07)',
  },
  body_container: { width: 210, height: 260 },

  helmet: {
    position: 'absolute',
    top: 0,
    left: 47,
    width: 117,
    height: 50,
    borderTopLeftRadius: 60,
    borderTopRightRadius: 60,
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
    backgroundColor: C.ORANGE,
    alignItems: 'center',
    zIndex: 10,
  },
  helmetBrim: {
    position: 'absolute',
    left: -12,
    bottom: -5,
    width: 141,
    height: 13,
    borderRadius: 12,
    backgroundColor: '#ed6500',
  },
  helmetLogo: {
    position: 'absolute',
    top: 12,
    width: 27,
    height: 23,
    borderRadius: 5,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  helmetLogoText: { fontSize: 12 },

  head: {
    position: 'absolute',
    top: 20,
    left: 55,
    width: 101,
    height: 104,
    borderRadius: 48,
    backgroundColor: SKIN,
    zIndex: 7,
  },
  hair: {
    position: 'absolute',
    top: 4,
    left: 13,
    width: 74,
    height: 31,
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    backgroundColor: HAIR,
  },
  eyebrow: { position: 'absolute', top: 40, width: 20, height: 5, borderRadius: 6, backgroundColor: '#211a18' },
  eyebrowLeft: { left: 24, transform: [{ rotate: '-5deg' }] },
  eyebrowRight: { right: 24, transform: [{ rotate: '5deg' }] },
  eye: {
    position: 'absolute',
    top: 52,
    width: 11,
    height: 16,
    borderRadius: 6,
    backgroundColor: '#171519',
    overflow: 'hidden',
  },
  eyeLeft: { left: 26 },
  eyeRight: { right: 26 },
  eyelid: { position: 'absolute', left: -1, top: 0, width: 14, height: 18, backgroundColor: SKIN },
  nose: {
    position: 'absolute',
    left: '50%',
    marginLeft: -4,
    top: 66,
    width: 8,
    height: 12,
    borderRadius: 4,
    backgroundColor: SKIN_SHADE,
  },
  smileLine: {
    position: 'absolute',
    left: '50%',
    marginLeft: -20,
    bottom: 15,
    width: 40,
    height: 12,
    borderBottomWidth: 3,
    borderBottomColor: '#5c3a30',
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    zIndex: 9,
  },

  torso: {
    position: 'absolute',
    top: 126,
    left: 49,
    width: 111,
    height: 111,
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
    backgroundColor: NAVY,
    zIndex: 5,
    alignItems: 'center',
  },
  suspender: { position: 'absolute', top: 0, width: 13, height: 67, borderRadius: 8, backgroundColor: C.ORANGE, zIndex: 4 },
  suspenderLeft: { left: 17, transform: [{ rotate: '-4deg' }] },
  suspenderRight: { right: 17, transform: [{ rotate: '4deg' }] },
  suspenderButton: { position: 'absolute', top: 55, width: 9, height: 9, borderRadius: 5, backgroundColor: '#fff', zIndex: 8 },
  buttonLeft: { left: 19 },
  buttonRight: { right: 19 },
  shirtLogo: { position: 'absolute', top: 56, color: C.TEXT, fontSize: 13 },

  leftArm: {
    position: 'absolute',
    top: 134,
    left: 27,
    width: 28,
    height: 74,
    borderRadius: 16,
    backgroundColor: NAVY,
    transform: [{ rotate: '16deg' }],
    zIndex: 6,
  },
  normalHand: { position: 'absolute', bottom: -13, left: -3, width: 28, height: 28, borderRadius: 14, backgroundColor: SKIN },

  waveArm: { position: 'absolute', top: 123, right: 18, width: 31, height: 90, borderRadius: 18, backgroundColor: NAVY, zIndex: 9 },
  waveHand: { position: 'absolute', left: -13, top: -42, width: 49, height: 55, zIndex: 20 },
  palm: { position: 'absolute', left: 11, bottom: 0, width: 29, height: 32, borderRadius: 16, backgroundColor: SKIN },
  finger: { position: 'absolute', bottom: 23, width: 8, borderRadius: 7, backgroundColor: SKIN },
  finger1: { width: 11, height: 25, left: 2, bottom: 5, transform: [{ rotate: '-48deg' }] },
  finger2: { height: 29, left: 11, transform: [{ rotate: '-8deg' }] },
  finger3: { height: 35, left: 20 },
  finger4: { height: 31, left: 28, transform: [{ rotate: '7deg' }] },
  finger5: { height: 24, left: 36, bottom: 24, transform: [{ rotate: '20deg' }] },

  toolBelt: {
    position: 'absolute',
    top: 227,
    left: 42,
    width: 126,
    height: 19,
    borderRadius: 5,
    backgroundColor: BELT,
    zIndex: 10,
  },
  beltBuckle: {
    position: 'absolute',
    left: '50%',
    marginLeft: -12,
    top: 2,
    width: 17,
    height: 15,
    borderWidth: 2.5,
    borderColor: BUCKLE,
    borderRadius: 3,
  },
  toolBox: {
    position: 'absolute',
    top: 232,
    left: 154,
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: C.ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 11,
  },
});

/* =========================================================
   SHARED CARD STYLES (login + signup)
========================================================= */

export const a = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.BG },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: Platform.OS === 'ios' ? 96 : 68,
    paddingBottom: 40,
  },
  brand: { alignItems: 'center', marginBottom: 4 },
  brandText: { color: C.TEXT, fontSize: 30, letterSpacing: -1.5 },
  brandSub: { color: C.MUTED, fontSize: 12, marginTop: 4 },

  card: {
    backgroundColor: C.PANEL,
    borderWidth: 1,
    borderColor: C.BORDER,
    borderRadius: 24,
    padding: 26,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 18 },
  },
  tag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 50,
    borderWidth: 1,
    borderColor: 'rgba(255,113,0,0.35)',
    backgroundColor: 'rgba(255,113,0,0.07)',
  },
  tagText: { color: C.ORANGE, fontSize: 10, letterSpacing: 0.8 },
  title: { color: C.TEXT, fontSize: 28, letterSpacing: -1, marginTop: 16 },
  subtitle: { color: C.MUTED, fontSize: 13.5, lineHeight: 21, marginTop: 6, marginBottom: 26 },

  group: { marginBottom: 18 },
  label: { color: '#e4e4e8', fontSize: 12.5, marginBottom: 8 },

  primary: {
    height: 56,
    marginTop: 4,
    borderRadius: 13,
    backgroundColor: C.ORANGE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    elevation: 6,
    shadowColor: C.ORANGE,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  primaryText: { color: '#080808', fontSize: 15 },
  primaryArrow: { color: '#080808', fontSize: 18 },
  disabled: { opacity: 0.7 },

  switchRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 18 },
  switchText: { color: C.MUTED, fontSize: 13 },
  switchLink: { color: C.ORANGE, fontSize: 13 },

  note: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 22,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: C.BORDER,
  },
  noteText: { color: '#737681', fontSize: 11 },
  tagline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginTop: 22 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.SUCCESS },
  taglineText: { color: '#b8bbc4', fontSize: 12 },
});