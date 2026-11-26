import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Vibration,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import {
  useFonts,
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_800ExtraBold,
} from '@expo-google-fonts/poppins';

import { SERVER_URL as API_URL } from '../../../constants/server';

/* ====================== THEME ====================== */

const F = {
  reg: 'Poppins_400Regular',
  med: 'Poppins_500Medium',
  semi: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
  black: 'Poppins_800ExtraBold',
};

const C = {
  bg: '#0a0a0d',
  card: '#101015',
  raised: '#17171e',
  field: '#0c0c11',
  border: '#24242d',
  hairline: '#1c1c24',
  text: '#f5f5f7',
  muted: '#868693',
  orange: '#ff7a00',
  orangeLight: '#ff9a42',
  orangeSoft: 'rgba(255,122,0,0.10)',
  orangeBorder: 'rgba(255,122,0,0.28)',
  success: '#4ade80',
  successSoft: 'rgba(74,222,128,0.10)',
  successBorder: 'rgba(74,222,128,0.28)',
  amber: '#fbbf24',
  danger: '#ff7a7a',
  dangerSoft: 'rgba(255,122,122,0.12)',
  dangerBorder: 'rgba(255,122,122,0.35)',
  dark: '#0a0a0d',
};

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type ToastType = 'success' | 'error' | 'info';

const endSentence = (t: string) => {
  const x = (t || '').trim();
  return /[.!?]$/.test(x) ? x : `${x}.`;
};

/* ====================== TOAST ====================== */

function Toast({ title, msg, type }: { title: string; msg: string; type: ToastType }) {
  const v = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(v, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 6 }).start();
  }, []);

  const tone =
    type === 'error'
      ? { icon: 'close-circle' as const, fg: C.danger, bg: C.dangerSoft, bd: C.dangerBorder }
      : type === 'info'
      ? { icon: 'information-circle' as const, fg: C.orangeLight, bg: C.orangeSoft, bd: C.orangeBorder }
      : { icon: 'checkmark-circle' as const, fg: C.success, bg: C.successSoft, bd: C.successBorder };

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        s.toastWrap,
        { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-28, 0] }) }] },
      ]}
    >
      <View style={[s.toast, { borderColor: tone.bd }]}>
        <View style={[s.toastIcon, { backgroundColor: tone.bg, borderColor: tone.bd }]}>
          <Ionicons name={tone.icon} size={20} color={tone.fg} />
        </View>
        <View style={s.toastBody}>
          <Text style={s.toastTitle}>{title}</Text>
          <Text style={s.toastText}>{msg}</Text>
        </View>
      </View>
    </Animated.View>
  );
}

/* ====================== FLOATING-LABEL PASSWORD FIELD ====================== */

function PasswordField({
  label,
  icon,
  value,
  onChangeText,
  inputRef,
  returnKeyType = 'next',
  onSubmitEditing,
  status,
}: {
  label: string;
  icon: IconName;
  value: string;
  onChangeText: (v: string) => void;
  inputRef?: React.RefObject<{ focus: () => void } | null>;
  returnKeyType?: 'next' | 'done';
  onSubmitEditing?: () => void;
  status?: 'good' | 'bad' | null;
}) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);

  const lifted = focused || value.length > 0;
  const a = useRef(new Animated.Value(lifted ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(a, {
      toValue: lifted ? 1 : 0,
      duration: 170,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [lifted]);

  const labelTop = a.interpolate({ inputRange: [0, 1], outputRange: [20, 9] });
  const labelSize = a.interpolate({ inputRange: [0, 1], outputRange: [14, 11] });

  const accent = status === 'bad' ? C.danger : status === 'good' ? C.success : C.orange;

  return (
    <View
      style={[
        s.field,
        focused && { borderColor: accent, backgroundColor: '#0f0f13' },
        !focused && status === 'bad' && { borderColor: C.dangerBorder },
        !focused && status === 'good' && { borderColor: C.successBorder },
      ]}
    >
      <Ionicons name={icon} size={19} color={focused ? accent : C.muted} />

      <View style={s.fieldBody}>
        <Animated.Text
          pointerEvents="none"
          numberOfLines={1}
          style={[s.floatLabel, { top: labelTop, fontSize: labelSize, color: focused ? accent : C.muted }]}
        >
          {label}
        </Animated.Text>
        <TextInput
          ref={inputRef as any}
          value={value}
          onChangeText={onChangeText}
          selectionColor={C.orange}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          blurOnSubmit={returnKeyType === 'done'}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={s.fieldInput}
        />
      </View>

      {status === 'good' ? <Ionicons name="checkmark-circle" size={18} color={C.success} /> : null}
      {status === 'bad' ? <Ionicons name="close-circle" size={18} color={C.danger} /> : null}

      <Pressable
        onPress={() => setVisible((v) => !v)}
        hitSlop={10}
        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
        style={({ pressed }) => [s.eyeBtn, pressed && { opacity: 0.6 }]}
      >
        <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={C.muted} />
      </Pressable>
    </View>
  );
}

/* ====================== SCREEN ====================== */

export default function ChangePasswordScreen() {
  const [fontsLoaded] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
  });

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const newRef = useRef<{ focus: () => void } | null>(null);
  const confirmRef = useRef<{ focus: () => void } | null>(null);

  // one gentle entrance for the whole screen
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!fontsLoaded) return;
    Animated.timing(enter, {
      toValue: 1,
      duration: 520,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [fontsLoaded]);

  const [toast, setToast] = useState<{ id: number; title: string; msg: string; type: ToastType } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string, type: ToastType = 'success', title?: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    if (type === 'success') Vibration.vibrate([0, 50, 40, 50]);
    if (type === 'error') Vibration.vibrate(160);
    const autoTitle =
      type === 'error' ? 'Something went wrong' : type === 'info' ? 'Check your details' : 'Done';
    setToast({ id: Date.now(), title: title || autoTitle, msg, type });
    toastTimer.current = setTimeout(() => setToast(null), 3800);
  };

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  /* ---------- strength ---------- */
  const checks = [
    { ok: newPassword.length >= 8, tip: 'at least 8 characters' },
    { ok: /[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword), tip: 'both upper and lower case letters' },
    { ok: /\d/.test(newPassword), tip: 'a number' },
    { ok: /[^A-Za-z0-9]/.test(newPassword), tip: 'a symbol such as ! or @' },
  ];
  const score = newPassword ? checks.filter((c) => c.ok).length : 0;
  const nextTip = checks.find((c) => !c.ok)?.tip;

  const strength = [
    { label: '', color: C.border },
    { label: 'Weak', color: C.danger },
    { label: 'Fair', color: C.amber },
    { label: 'Good', color: C.orangeLight },
    { label: 'Strong', color: C.success },
  ][score];

  const confirmStatus: 'good' | 'bad' | null =
    confirmPassword.length === 0 ? null : confirmPassword === newPassword ? 'good' : 'bad';

  /* ---------- submit ---------- */
  const changePassword = async () => {
    if (busy) return;

    if (!currentPassword || !newPassword || !confirmPassword) {
      showToast('Please fill in your current password, a new password and its confirmation.', 'info');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast(
        'The new password and its confirmation do not match. Please check both and try again.',
        'error',
        'Passwords do not match',
      );
      return;
    }
    if (newPassword === currentPassword) {
      showToast('Your new password must be different from your current password.', 'info', 'Choose a new password');
      return;
    }

    setBusy(true);
    try {
      const token = await AsyncStorage.getItem('technicianToken');
      const stored = await AsyncStorage.getItem('technician');
      const technician = stored ? JSON.parse(stored) : null;

      if (!token || !technician?.id) {
        showToast('Your session has expired. Please log in again to change your password.', 'error', 'Session expired');
        return;
      }

      // give up after 12 seconds instead of spinning forever
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);

      let response: Response;
      try {
        response = await fetch(`${API_URL}/api/technician/change-password/${technician.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ currentPassword, newPassword }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      const raw = await response.text();
      let data: any = {};
      try {
        data = JSON.parse(raw);
      } catch {
        console.log('Change password non-JSON response:', response.status, raw.slice(0, 200));
      }

      if (response.ok && data.success) {
        showToast(
          'Your password has been changed. Use the new password the next time you log in.',
          'success',
          'Password updated',
        );
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        showToast(
          `${endSentence(data.message || `We couldn't change your password (error ${response.status})`)} Please try again.`,
          'error',
          'Password not changed',
        );
      }
    } catch (e: any) {
      console.log('Change password error:', e);
      const timedOut = e?.name === 'AbortError';
      showToast(
        timedOut
          ? "The server didn't respond in time. Make sure your phone and computer are on the same Wi-Fi and the server is running."
          : "We couldn't reach the server. Check your connection and try again.",
        'error',
        'Password not changed',
      );
    } finally {
      setBusy(false);
    }
  };

  if (!fontsLoaded) {
    return (
      <View style={[s.screen, s.center]}>
        <ActivityIndicator color={C.orange} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={{
            opacity: enter,
            transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
          }}
        >
          {/* ---------- emblem + heading ---------- */}
          <View style={s.top}>
            <View style={s.ringOuter}>
              <View style={s.ringMid}>
                <View style={s.emblem}>
                  <Ionicons name="lock-closed" size={26} color={C.orange} />
                </View>
              </View>
            </View>

         
            <Text style={s.subtitle}>
              Pick something strong that you don’t use on any other app or website.
            </Text>
          </View>

          {/* ---------- form ---------- */}
          <View style={s.card}>
            <View style={s.cardEdge} pointerEvents="none" />

            <PasswordField
              label="Current password"
              icon="lock-closed-outline"
              value={currentPassword}
              onChangeText={setCurrentPassword}
              onSubmitEditing={() => newRef.current?.focus()}
            />

            <View style={s.sep}>
              <View style={s.sepLine} />
              <Text style={s.sepText}>New password</Text>
              <View style={s.sepLine} />
            </View>

            <PasswordField
              label="New password"
              icon="key-outline"
              value={newPassword}
              onChangeText={setNewPassword}
              inputRef={newRef}
              onSubmitEditing={() => confirmRef.current?.focus()}
            />

            {/* strength: one slim line + one helpful tip */}
            <View style={s.strength}>
              <View style={s.bars}>
                {[1, 2, 3, 4].map((i) => (
                  <View
                    key={i}
                    style={[s.bar, { backgroundColor: i <= score ? strength.color : C.border }]}
                  />
                ))}
              </View>
              <View style={s.strengthRow}>
                <Text style={s.tip} numberOfLines={2}>
                  {!newPassword
                    ? 'Use 8 or more characters with a mix of letters, numbers and symbols.'
                    : score === 4
                    ? 'Excellent. This is a strong password.'
                    : `Add ${nextTip} to make it stronger.`}
                </Text>
                {newPassword ? (
                  <Text style={[s.strengthWord, { color: strength.color }]}>{strength.label}</Text>
                ) : null}
              </View>
            </View>

            <PasswordField
              label="Confirm new password"
              icon="checkmark-done-outline"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              inputRef={confirmRef}
              returnKeyType="done"
              onSubmitEditing={changePassword}
              status={confirmStatus}
            />

            {confirmStatus === 'bad' ? (
              <Text style={s.mismatch}>These passwords don’t match yet.</Text>
            ) : null}

            <Pressable
              onPress={changePassword}
              disabled={busy}
              style={({ pressed }) => [
                s.primaryBtn,
                busy && { opacity: 0.6 },
                pressed && { transform: [{ scale: 0.985 }] },
              ]}
            >
              <View pointerEvents="none" style={s.btnShine} />
              {busy ? (
                <ActivityIndicator color={C.dark} />
              ) : (
                <>
                  <Text style={s.primaryBtnText}>Update password</Text>
                  <Ionicons name="arrow-forward" size={18} color={C.dark} />
                </>
              )}
            </Pressable>
          </View>
        </Animated.View>
      </ScrollView>

      {toast ? <Toast key={toast.id} title={toast.title} msg={toast.msg} type={toast.type} /> : null}
    </KeyboardAvoidingView>
  );
}

/* ====================== STYLES ====================== */

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: 22, paddingTop: 30, paddingBottom: 60 },

  /* top */
  top: { alignItems: 'center', marginBottom: 28 },
  ringOuter: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,122,0,0.14)',
    marginBottom: 22,
  },
  ringMid: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,122,0,0.26)',
    backgroundColor: 'rgba(255,122,0,0.05)',
  },
  emblem: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.card,
    borderWidth: 2,
    borderColor: C.orange,
    shadowColor: C.orange,
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  title: {
    color: C.text,
    fontFamily: F.bold,
    fontSize: 28,
    letterSpacing: -0.6,
    lineHeight: 38,
  },
  subtitle: {
    color: C.muted,
    fontFamily: F.reg,
    fontSize: 13.5,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 290,
  },

  /* form card */
  card: {
    padding: 22,
    borderRadius: 28,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    overflow: 'hidden',
  },
  cardEdge: {
    position: 'absolute',
    top: 0,
    left: 36,
    right: 36,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },

  /* separator with label */
  sep: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 22 },
  sepLine: { flex: 1, height: 1, backgroundColor: C.hairline },
  sepText: { color: C.muted, fontFamily: F.med, fontSize: 12 },

  /* floating-label field */
  field: {
    height: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 16,
    paddingRight: 8,
    borderRadius: 16,
    backgroundColor: C.field,
    borderWidth: 1,
    borderColor: C.border,
  },
  fieldBody: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  floatLabel: { position: 'absolute', left: 0, fontFamily: F.med },
  fieldInput: {
    height: 38,
    color: C.text,
    fontFamily: F.med,
    fontSize: 15,
    padding: 0,
    paddingBottom: 7,
    includeFontPadding: false,
  },
  eyeBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },

  /* strength */
  strength: { marginTop: 12, marginBottom: 18, gap: 9 },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
  strengthRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  tip: { flex: 1, color: C.muted, fontFamily: F.reg, fontSize: 12, lineHeight: 18 },
  strengthWord: { fontFamily: F.semi, fontSize: 12, lineHeight: 18 },

  mismatch: { color: C.danger, fontFamily: F.med, fontSize: 12, marginTop: 8, marginLeft: 4 },

  /* button */
  primaryBtn: {
    minHeight: 58,
    marginTop: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: 18,
    backgroundColor: C.orange,
    overflow: 'hidden',
    shadowColor: C.orange,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  btnShine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  primaryBtnText: { color: C.dark, fontFamily: F.bold, fontSize: 15, letterSpacing: 0.1 },

  /* toast */
  toastWrap: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 56 : 36,
    left: 16,
    right: 16,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    backgroundColor: C.raised,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  toastIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  toastBody: { flex: 1, gap: 2 },
  toastTitle: { color: C.text, fontFamily: F.semi, fontSize: 14, lineHeight: 20 },
  toastText: { color: C.muted, fontFamily: F.reg, fontSize: 12, lineHeight: 18 },
});