import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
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
  card: '#121217',
  raised: '#17171e',
  input: '#0e0e13',
  border: '#23232b',
  hairline: '#1c1c24',
  text: '#f5f5f7',
  muted: '#8b8b97',
  orange: '#ff7a00',
  orangeLight: '#ff9a42',
  orangeSoft: 'rgba(255,122,0,0.10)',
  orangeBorder: 'rgba(255,122,0,0.28)',
  success: '#4ade80',
  successSoft: 'rgba(74,222,128,0.10)',
  successBorder: 'rgba(74,222,128,0.28)',
  amber: '#fbbf24',
  amberSoft: 'rgba(251,191,36,0.10)',
  amberBorder: 'rgba(251,191,36,0.25)',
  danger: '#ff7a7a',
  dangerBorder: 'rgba(255,122,122,0.30)',
  dark: '#0a0a0d',
};

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 5 * 1024 * 1024;

type Picked = { uri: string; name: string; type: string };

// Cloudinary URLs are absolute (https://res.cloudinary.com/...); relative paths get the API host
const absUrl = (url?: string | null) => {
  if (!url) return null;
  return url.startsWith('http') ? url : `${API_URL}${url}`;
};

const initialsOf = (name: string) =>
  (name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('') || 'T';

const serviceLabel = (service: string) => {
  const t = (service || '').trim().toLowerCase();
  if (!t) return '';
  const sentence = t.charAt(0).toUpperCase() + t.slice(1);
  return sentence.replace(/^Ac\b/, 'AC').replace(/^Cctv\b/, 'CCTV');
};

const blobToDataUri = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

// Multipart upload through XMLHttpRequest.
// Newer Expo SDKs replace the global fetch, and it rejects React Native style
// FormData parts ({ uri, name, type }) with "Unsupported FormDataPart implementation".
// XHR uses the native networking layer, which supports them.
type UploadResult = { ok: boolean; status: number; data: any };

const uploadForm = (
  url: string,
  method: 'POST' | 'PUT',
  token: string,
  body: FormData,
): Promise<UploadResult> =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.timeout = 60000;
    xhr.onload = () => {
      let data: any = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        console.log('Non-JSON upload response:', xhr.status, String(xhr.responseText).slice(0, 200));
      }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, data });
    };
    xhr.onerror = () => reject(new Error('Network request failed'));
    xhr.ontimeout = () => reject(new Error('Upload timed out'));
    xhr.send(body);
  });

// Opens the gallery and validates the image (type + size)
async function pickImage(): Promise<Picked | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permission needed', 'Allow photo access in your phone settings to choose an image.');
    return null;
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.8,
  });
  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  const type = asset.mimeType || 'image/jpeg';

  if (!ALLOWED_TYPES.includes(type)) {
    Alert.alert('Invalid image', 'Only JPG, PNG or WebP images are allowed.');
    return null;
  }
  if (asset.fileSize && asset.fileSize > MAX_SIZE) {
    Alert.alert('Image too large', 'Image must be 5 MB or smaller.');
    return null;
  }

  const ext = type.split('/')[1] || 'jpg';
  return { uri: asset.uri, name: asset.fileName || `upload.${ext}`, type };
}

/* ====================== SMALL COMPONENTS ====================== */

const endSentence = (t: string) => {
  const x = (t || '').trim();
  return /[.!?]$/.test(x) ? x : `${x}.`;
};

// "a" -> "a", "a, b" -> "a and b", "a, b, c" -> "a, b and c"
const listOf = (items: string[]) =>
  items.length <= 1 ? items[0] || '' : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

type ToastType = 'success' | 'error' | 'info';

function Toast({ title, msg, type }: { title: string; msg: string; type: ToastType }) {
  const v = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(v, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 6 }).start();
  }, []);

  const tone =
    type === 'error'
      ? { icon: 'close-circle' as const, fg: C.danger, bg: 'rgba(255,122,122,0.12)', bd: C.dangerBorder }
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

function SectionTitle({
  icon,
  title,
  sub,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  sub?: string;
}) {
  return (
    <View style={s.sectionHead}>
      <View style={s.sectionIcon}>
        <Ionicons name={icon} size={18} color={C.orange} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.sectionTitle}>{title}</Text>
        {sub ? <Text style={s.sectionSub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

function Field({
  label,
  icon,
  readOnly,
  ...props
}: {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  readOnly?: boolean;
} & TextInputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={s.fieldRow}>
      <Text style={s.label}>{label}</Text>
      <View
        style={[
          s.inputWrap,
          readOnly && s.inputWrapReadOnly,
          focused && !readOnly && s.inputWrapFocused,
        ]}
      >
        <Ionicons name={icon} size={17} color={focused && !readOnly ? C.orange : C.muted} />
        <TextInput
          {...props}
          editable={!readOnly}
          placeholderTextColor="#5f6270"
          selectionColor={C.orange}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          style={[s.input, readOnly && s.inputReadOnly]}
        />
        {readOnly ? <Ionicons name="lock-closed" size={14} color={C.muted} /> : null}
      </View>
    </View>
  );
}

/* ====================== SCREEN ====================== */

export default function MyProfileScreen() {
  const { height: winH } = useWindowDimensions();

  const [fontsLoaded] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
  });

  const authRef = useRef<{ token: string; technician: any } | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // profile
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [serviceType, setServiceType] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [experience, setExperience] = useState('');
  const [saving, setSaving] = useState(false);

  // photo
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  // govt id
  const [hasGovtId, setHasGovtId] = useState(false);
  const [govtImg, setGovtImg] = useState<string | null>(null);
  const [govtLoading, setGovtLoading] = useState(false);
  const [govtError, setGovtError] = useState('');
  const [govtPicked, setGovtPicked] = useState<Picked | null>(null);
  const [govtBusy, setGovtBusy] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);

  // last saved values, used to detect what actually changed
  const original = useRef({ phone: '', city: '', state: '', pincode: '', experience: '' });

  // toast
  const [toast, setToast] = useState<{ id: number; title: string; msg: string; type: ToastType } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string, type: ToastType = 'success', title?: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    // short buzz so the person feels that a change was applied (or failed)
    if (type === 'success') Vibration.vibrate([0, 50, 40, 50]);
    if (type === 'error') Vibration.vibrate(160);
    const autoTitle =
      type === 'error' ? 'Something went wrong' : type === 'info' ? 'Nothing to save' : 'Changes saved';
    setToast({ id: Date.now(), title: title || autoTitle, msg, type });
    toastTimer.current = setTimeout(() => setToast(null), 3800);
  };

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const saveTechnicianLocal = async (changes: Record<string, any>) => {
    if (!authRef.current) return;
    Object.assign(authRef.current.technician, changes);
    await AsyncStorage.setItem('technician', JSON.stringify(authRef.current.technician));
  };

  /* ---------- load profile ---------- */
  const loadProfile = useCallback(async () => {
    try {
      setLoadError('');

      const token = await AsyncStorage.getItem('technicianToken');
      const stored = await AsyncStorage.getItem('technician');
      const technician = stored ? JSON.parse(stored) : null;

      if (!token || !technician?.id) {
        setLoadError('Please log in again.');
        return;
      }

      authRef.current = { token, technician };

      const response = await fetch(`${API_URL}/api/technician/profile/${technician.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setLoadError(data.message || 'Unable to load your profile.');
        return;
      }

      const t = data.technician;

      setName(t.name || '');
      setEmail(t.email || '');
      setServiceType(t.serviceType || '');
      setPhone(t.phone || '');
      setCity(t.city || '');
      setState(t.state || '');
      setPincode(t.pincode || '');
      setExperience(t.experience !== undefined && t.experience !== null ? String(t.experience) : '');

      original.current = {
        phone: t.phone || '',
        city: t.city || '',
        state: t.state || '',
        pincode: t.pincode || '',
        experience: t.experience !== undefined && t.experience !== null ? String(t.experience) : '',
      };

      setPhotoUrl(absUrl(t.profilePhotoUrl));
      setPhotoFailed(false);
      setHasGovtId(Boolean(t.hasGovtId));

      await saveTechnicianLocal({
        profilePhotoUrl: t.profilePhotoUrl || null,
        hasGovtId: Boolean(t.hasGovtId),
      });
    } catch (e) {
      console.log('Load profile error:', e);
      setLoadError('Unable to connect to the server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  /* ---------- load govt ID image ----------
     The ID is private, so the request must carry the login token.
     Works with both backend styles:
       1. the endpoint streams the image itself (image/*)  -> converted to a data URI
       2. the endpoint returns JSON with a (signed) Cloudinary URL -> that URL is used
  */
  const loadGovtId = useCallback(async () => {
    const auth = authRef.current;
    if (!auth) return;

    setGovtLoading(true);
    setGovtError('');

    try {
      const res = await fetch(`${API_URL}/api/technician/govt-id/${auth.technician.id}`, {
        headers: { Authorization: `Bearer ${auth.token}` },
      });

      if (!res.ok) throw new Error(`Server returned ${res.status}`);

      const contentType = res.headers.get('content-type') || '';

      if (contentType.includes('application/json')) {
        const data = await res.json();
        const url =
          data.url || data.govtIdUrl || data.secure_url || data.imageUrl || data.govtId || data.signedUrl;
        if (!url) throw new Error('No image URL in the response');
        setGovtImg(absUrl(url));
      } else {
        const blob = await res.blob();
        setGovtImg(await blobToDataUri(blob));
      }
    } catch (e: any) {
      console.log('Govt ID load error:', e);
      setGovtImg(null);
      setGovtError(e?.message || 'Could not load');
    } finally {
      setGovtLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hasGovtId) loadGovtId();
  }, [hasGovtId, loadGovtId]);

  /* ---------- profile photo ---------- */
  const changePhoto = async () => {
    const auth = authRef.current;
    if (!auth || photoBusy) return;

    const picked = await pickImage();
    if (!picked) return;

    setPhotoBusy(true);

    try {
      const formData = new FormData();
      formData.append('profilePhoto', {
        uri: picked.uri,
        name: picked.name,
        type: picked.type,
      } as any);

      // No Content-Type header: the multipart boundary is set automatically
      const response = await uploadForm(
        `${API_URL}/api/technician/profile-photo/${auth.technician.id}`,
        'PUT',
        auth.token,
        formData,
      );
      const data = response.data;

      if (response.ok && data.success) {
        // the backend may name the field differently
        const newUrl =
          data.profilePhotoUrl ||
          data.photoUrl ||
          data.secure_url ||
          data.url ||
          data.technician?.profilePhotoUrl ||
          null;

        if (newUrl) {
          const base = absUrl(newUrl) || '';
          // cache-buster so the old photo isn't shown
          setPhotoUrl(`${base}${base.includes('?') ? '&' : '?'}t=${Date.now()}`);
          setPhotoFailed(false);
          await saveTechnicianLocal({ profilePhotoUrl: newUrl });
          showToast('Your profile photo has been updated.', 'success', 'Photo updated');
        } else {
          // upload worked but no URL came back: reload the profile to get it
          await loadProfile();
          showToast('Your profile photo has been updated.', 'success', 'Photo updated');
        }
      } else {
        console.log('Photo upload failed:', response.status, data);
        showToast(
          `${endSentence(data.message || `We couldn't update your profile photo (error ${response.status})`)} Please try again.`,
          'error',
          'Photo not updated',
        );
      }
    } catch (e) {
      console.log('Photo upload error:', e);
      showToast("We couldn't reach the server. Check your connection and try again.", 'error', 'Photo not updated');
    } finally {
      setPhotoBusy(false);
    }
  };

  /* ---------- government ID (upload once, then locked) ---------- */
  const chooseGovtId = async () => {
    const picked = await pickImage();
    if (picked) setGovtPicked(picked);
  };

  const uploadGovtId = () => {
    if (!govtPicked) {
      showToast('Please choose an image of your government ID before uploading.', 'info', 'Image needed');
      return;
    }
    Alert.alert(
      'Upload Government ID?',
      'Once uploaded, this ID cannot be changed or removed. Make sure the image is clear and correct.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Upload', onPress: doUploadGovtId },
      ],
    );
  };

  const doUploadGovtId = async () => {
    const auth = authRef.current;
    if (!auth || !govtPicked) return;

    setGovtBusy(true);

    try {
      const formData = new FormData();
      formData.append('govtId', {
        uri: govtPicked.uri,
        name: govtPicked.name,
        type: govtPicked.type,
      } as any);

      const response = await uploadForm(
        `${API_URL}/api/technician/govt-id/${auth.technician.id}`,
        'POST',
        auth.token,
        formData,
      );
      const data = response.data;

      if (response.ok && data.success) {
        showToast('Your government ID has been uploaded and is now locked.', 'success', 'ID uploaded');
        await saveTechnicianLocal({ hasGovtId: true });
        setGovtPicked(null);
        setHasGovtId(true); // triggers loadGovtId
      } else {
        console.log('Govt ID upload failed:', response.status, data);
        showToast(
          `${endSentence(data.message || `We couldn't upload your government ID (error ${response.status})`)} Please try again.`,
          'error',
          'ID not uploaded',
        );
      }
    } catch (e) {
      console.log('Govt ID upload error:', e);
      showToast("We couldn't reach the server. Check your connection and try again.", 'error', 'ID not uploaded');
    } finally {
      setGovtBusy(false);
    }
  };

  /* ---------- save profile ---------- */
  const saveProfile = async () => {
    const auth = authRef.current;
    if (!auth || saving) return;

    // work out which fields were actually edited
    const now = { phone, city, state, pincode, experience };
    const labels: Record<string, string> = {
      phone: 'phone number',
      city: 'city',
      state: 'state',
      pincode: 'pincode',
      experience: 'experience',
    };
    const changed = (Object.keys(now) as (keyof typeof now)[])
      .filter((k) => now[k].trim() !== original.current[k].trim())
      .map((k) => labels[k]);

    if (changed.length === 0) {
      showToast("You haven't changed anything yet, so there is nothing to save.", 'info', 'Nothing to save');
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(`${API_URL}/api/technician/profile/${auth.technician.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.token}`,
        },
        body: JSON.stringify({ name, phone, city, state, pincode, experience }),
      });
      const data = await response.json();

      if (data.success) {
        await saveTechnicianLocal({ name });
        original.current = { ...now };
        showToast(
          `Your ${listOf(changed)} ${changed.length > 1 ? 'have' : 'has'} been updated.`,
          'success',
          'Profile updated',
        );
      } else {
        showToast(
          `${endSentence(data.message || "We couldn't update your profile")} Please try again.`,
          'error',
          'Profile not updated',
        );
      }
    } catch (e) {
      console.log('Save profile error:', e);
      showToast("We couldn't reach the server. Check your connection and try again.", 'error', 'Profile not updated');
    } finally {
      setSaving(false);
    }
  };

  /* ====================== RENDER ====================== */

  if (loading || !fontsLoaded) {
    return (
      <View style={[s.screen, s.center]}>
        <ActivityIndicator size="large" color={C.orange} />
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={[s.screen, s.center, { padding: 24 }]}>
        <View style={s.errorIcon}>
          <Ionicons name="cloud-offline-outline" size={28} color={C.orange} />
        </View>
        <Text style={s.errorTitle}>Unable to load profile</Text>
        <Text style={s.errorText}>{loadError}</Text>
        <Pressable
          style={({ pressed }) => [s.retryBtn, pressed && { opacity: 0.8 }]}
          onPress={() => {
            setLoading(true);
            loadProfile();
          }}
        >
          <Text style={s.retryText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  const showPhoto = !!photoUrl && !photoFailed;

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ---------- hero: avatar with orange outline ---------- */}
        <View style={[s.card, s.hero]}>
          <View pointerEvents="none" style={s.heroEdge} />

          <Pressable onPress={changePhoto} disabled={photoBusy} style={s.avatarOuter}>
            {/* soft halo */}
            <View pointerEvents="none" style={s.avatarHalo} />
            {/* sleek orange outline */}
            <View style={s.avatarRing}>
              <View style={s.avatarInner}>
                {showPhoto ? (
                  <Image
                    source={{ uri: photoUrl! }}
                    style={s.avatarImg}
                    onError={() => setPhotoFailed(true)}
                  />
                ) : (
                  <Text style={s.avatarInitials}>{initialsOf(name)}</Text>
                )}
                {photoBusy ? (
                  <View style={s.avatarBusy}>
                    <ActivityIndicator color={C.orange} />
                  </View>
                ) : null}
              </View>
            </View>
            {/* camera badge */}
            <View style={s.cameraBadge}>
              <Ionicons name="pencil" size={19} color="#000000" style={s.pencilBold} />
            </View>
          </Pressable>

          <Text style={s.heroName} numberOfLines={1}>
            {name || 'Technician'}
          </Text>
          <View style={s.heroMetaRow}>
            {serviceType ? (
              <View style={s.servicePill}>
                <Ionicons name="construct" size={12} color={C.orangeLight} />
                <Text style={s.servicePillText}>{serviceLabel(serviceType)}</Text>
              </View>
            ) : null}
            {hasGovtId ? (
              <View style={s.verifiedPill}>
                <Ionicons name="shield-checkmark" size={12} color={C.success} />
                <Text style={s.verifiedPillText}>ID uploaded</Text>
              </View>
            ) : null}
          </View>
          {email ? (
            <Text style={s.heroEmail} numberOfLines={1}>
              {email}
            </Text>
          ) : null}
        </View>

        {/* ---------- government ID ---------- */}
        <View style={s.card}>
          <SectionTitle
            icon="id-card-outline"
            title="Government ID proof"
            sub={hasGovtId ? 'Stored securely and locked' : 'Required to receive jobs'}
          />

          {hasGovtId ? (
            <View>
              <Pressable
                onPress={() => govtImg && setViewerOpen(true)}
                disabled={!govtImg}
                style={({ pressed }) => [s.idPreview, pressed && { opacity: 0.9 }]}
              >
                {govtLoading ? (
                  <ActivityIndicator color={C.orange} />
                ) : govtImg ? (
                  <>
                    <Image
                      source={{ uri: govtImg }}
                      style={s.idPreviewImg}
                      resizeMode="cover"
                      blurRadius={Platform.OS === 'ios' ? 14 : 8}
                      onError={() => {
                        setGovtImg(null);
                        setGovtError('Image could not be displayed');
                      }}
                    />
                    <View style={s.idPreviewOverlay}>
                      <View style={s.idEye}>
                        <Ionicons name="eye-outline" size={20} color={C.text} />
                      </View>
                      <Text style={s.idPreviewHint}>Tap to view</Text>
                    </View>
                  </>
                ) : (
                  <View style={s.idFail}>
                    <Ionicons name="alert-circle-outline" size={26} color={C.amber} />
                    <Text style={s.idFailTitle}>Could not load your ID</Text>
                    {govtError ? (
                      <Text style={s.idFailText} numberOfLines={2}>
                        {govtError}
                      </Text>
                    ) : null}
                    <Pressable
                      onPress={loadGovtId}
                      style={({ pressed }) => [s.smallBtn, pressed && { opacity: 0.8 }]}
                    >
                      <Ionicons name="refresh" size={14} color={C.text} />
                      <Text style={s.smallBtnText}>Retry</Text>
                    </Pressable>
                  </View>
                )}
              </Pressable>

              <View style={s.lockNote}>
                <Ionicons name="lock-closed" size={14} color={C.orangeLight} />
                <Text style={s.lockNoteText}>
                  Your ID is verified by FixMate and cannot be changed or removed.
                </Text>
              </View>
            </View>
          ) : (
            <View>
              <View style={s.warning}>
                <Ionicons name="warning-outline" size={18} color={C.amber} />
                <Text style={s.warningText}>
                  Government ID is required. You can upload it only once and it cannot be changed later.
                </Text>
              </View>

              <Pressable
                onPress={chooseGovtId}
                style={({ pressed }) => [s.dropZone, govtPicked && s.dropZoneOn, pressed && { opacity: 0.85 }]}
              >
                {govtPicked ? (
                  <Image source={{ uri: govtPicked.uri }} style={s.dropThumb} />
                ) : (
                  <View style={s.dropIcon}>
                    <Ionicons name="cloud-upload-outline" size={22} color={C.orange} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={s.dropTitle} numberOfLines={1}>
                    {govtPicked ? govtPicked.name : 'Choose ID image'}
                  </Text>
                  <Text style={s.dropSub}>
                    {govtPicked ? 'Tap to pick a different image' : 'JPG, PNG or WebP, up to 5 MB'}
                  </Text>
                </View>
              </Pressable>

              <Pressable
                onPress={uploadGovtId}
                disabled={govtBusy || !govtPicked}
                style={({ pressed }) => [
                  s.primaryBtn,
                  (govtBusy || !govtPicked) && s.disabled,
                  pressed && { transform: [{ scale: 0.98 }] },
                ]}
              >
                {govtBusy ? (
                  <ActivityIndicator color={C.dark} />
                ) : (
                  <>
                    <Ionicons name="shield-checkmark" size={18} color={C.dark} />
                    <Text style={s.primaryBtnText}>Upload government ID</Text>
                  </>
                )}
              </Pressable>
            </View>
          )}
        </View>

        {/* ---------- details ---------- */}
        <View style={s.card}>
          <SectionTitle icon="person-circle-outline" title="Account" sub="These details can't be edited" />
          <Field label="Full name" icon="person-outline" value={name} readOnly />
          <Field label="Email address" icon="mail-outline" value={email} readOnly />
          <Field label="Service type" icon="construct-outline" value={serviceLabel(serviceType)} readOnly />
        </View>

        <View style={s.card}>
          <SectionTitle icon="create-outline" title="Contact and work" sub="Keep these up to date" />
          <Field
            label="Phone number"
            icon="call-outline"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />
          <Field label="City" icon="business-outline" value={city} onChangeText={setCity} />
          <Field label="State" icon="map-outline" value={state} onChangeText={setState} />
          <Field
            label="Pincode"
            icon="location-outline"
            value={pincode}
            onChangeText={setPincode}
            keyboardType="number-pad"
            maxLength={6}
          />
          <Field
            label="Experience (in years)"
            icon="ribbon-outline"
            value={experience}
            onChangeText={(v) => setExperience(v.replace(/\D/g, ''))}
            keyboardType="number-pad"
            maxLength={2}
          />

          <Pressable
            onPress={saveProfile}
            disabled={saving}
            style={({ pressed }) => [
              s.primaryBtn,
              saving && s.disabled,
              pressed && { transform: [{ scale: 0.98 }] },
            ]}
          >
            {saving ? (
              <ActivityIndicator color={C.dark} />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={18} color={C.dark} />
                <Text style={s.primaryBtnText}>Save changes</Text>
              </>
            )}
          </Pressable>
        </View>
      </ScrollView>

      {/* ---------- full-size ID viewer ---------- */}
      <Modal
        visible={viewerOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setViewerOpen(false)}
      >
        <View style={s.viewer}>
          <Pressable
            style={({ pressed }) => [s.viewerClose, pressed && { opacity: 0.7 }]}
            onPress={() => setViewerOpen(false)}
            accessibilityLabel="Close"
            hitSlop={8}
          >
            <Ionicons name="close" size={22} color={C.text} />
          </Pressable>

          <ScrollView
            maximumZoomScale={4}
            minimumZoomScale={1}
            centerContent
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={s.viewerScroll}
          >
            {govtImg ? (
              <Image
                source={{ uri: govtImg }}
                style={{ width: '100%', height: winH * 0.75 }}
                resizeMode="contain"
              />
            ) : null}
          </ScrollView>
        </View>
      </Modal>

      {/* ---------- toast ---------- */}
      {toast ? <Toast key={toast.id} title={toast.title} msg={toast.msg} type={toast.type} /> : null}
    </KeyboardAvoidingView>
  );
}

/* ====================== STYLES ====================== */

const AVATAR = 128;
const RING_PAD = 5;

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: 18, paddingTop: 24, paddingBottom: 60, gap: 16 },
  disabled: { opacity: 0.55 },

  /* cards */
  card: {
    padding: 20,
    borderRadius: 24,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
  },

  /* hero */
  hero: {
    alignItems: 'center',
    paddingTop: 30,
    paddingBottom: 22,
    overflow: 'hidden',
    borderColor: C.orangeBorder,
  },
  heroEdge: {
    position: 'absolute',
    top: 0,
    left: 32,
    right: 32,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },

  /* avatar with orange outline */
  avatarOuter: {
    width: AVATAR + RING_PAD * 2 + 4,
    height: AVATAR + RING_PAD * 2 + 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  avatarHalo: {
    position: 'absolute',
    width: AVATAR + 44,
    height: AVATAR + 44,
    borderRadius: (AVATAR + 44) / 2,
    backgroundColor: 'rgba(255,122,0,0.12)',
  },
  avatarRing: {
    width: AVATAR + RING_PAD * 2 + 4,
    height: AVATAR + RING_PAD * 2 + 4,
    borderRadius: (AVATAR + RING_PAD * 2 + 4) / 2,
    borderWidth: 2,
    borderColor: C.orange,
    padding: RING_PAD,
    backgroundColor: C.card,
    shadowColor: C.orange,
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  avatarInner: {
    flex: 1,
    borderRadius: AVATAR / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarInitials: { color: C.orangeLight, fontFamily: F.black, fontSize: 40, letterSpacing: 1 },
  avatarBusy: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10,10,13,0.6)',
  },
  pencilBold: {
    textShadowColor: '#000000',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 1.5,
  },
  cameraBadge: {
    position: 'absolute',
    right: 4,
    bottom: 6,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orange,
    borderWidth: 3,
    borderColor: C.card,
  },

  heroName: {
    color: C.text,
    fontFamily: F.bold,
    fontSize: 22,
    letterSpacing: -0.3,
    lineHeight: 30,
    maxWidth: '90%',
  },
  heroMetaRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 8 },
  servicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 26,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  servicePillText: { color: C.orangeLight, fontFamily: F.semi, fontSize: 12 },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 26,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: C.successSoft,
    borderWidth: 1,
    borderColor: C.successBorder,
  },
  verifiedPillText: { color: C.success, fontFamily: F.semi, fontSize: 12 },
  heroEmail: { color: C.muted, fontFamily: F.reg, fontSize: 12, marginTop: 10, maxWidth: '90%' },

  ghostBtn: {
    marginTop: 18,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  ghostBtnText: { color: C.orangeLight, fontFamily: F.semi, fontSize: 13 },

  /* section header */
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  sectionIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  sectionTitle: { color: C.text, fontFamily: F.bold, fontSize: 16, lineHeight: 22 },
  sectionSub: { color: C.muted, fontFamily: F.reg, fontSize: 12, marginTop: 1 },

  /* buttons */
  primaryBtn: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    backgroundColor: C.orange,
    marginTop: 4,
  },
  primaryBtnText: { color: C.dark, fontFamily: F.bold, fontSize: 14 },
  smallBtn: {
    marginTop: 4,
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.border,
  },
  smallBtnText: { color: C.text, fontFamily: F.semi, fontSize: 12 },

  /* government ID */
  idPreview: {
    height: 170,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.input,
    borderWidth: 1,
    borderColor: C.border,
  },
  idPreviewImg: { ...StyleSheet.absoluteFill },
  idPreviewOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(10,10,13,0.45)',
  },
  idEye: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10,10,13,0.7)',
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  idPreviewHint: { color: C.text, fontFamily: F.semi, fontSize: 12 },
  idFail: { alignItems: 'center', gap: 6, paddingHorizontal: 24 },
  idFailTitle: { color: C.text, fontFamily: F.semi, fontSize: 14, marginTop: 2 },
  idFailText: { color: C.muted, fontFamily: F.reg, fontSize: 11, textAlign: 'center' },
  lockNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  lockNoteText: { flex: 1, color: C.muted, fontFamily: F.med, fontSize: 12, lineHeight: 18 },

  warning: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: C.amberSoft,
    borderWidth: 1,
    borderColor: C.amberBorder,
    marginBottom: 14,
  },
  warningText: { flex: 1, color: C.text, fontFamily: F.med, fontSize: 12, lineHeight: 18 },

  dropZone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    marginBottom: 14,
    borderRadius: 18,
    backgroundColor: C.input,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#34343e',
  },
  dropZoneOn: { borderStyle: 'solid', borderColor: C.orangeBorder },
  dropIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  dropThumb: { width: 52, height: 52, borderRadius: 14, backgroundColor: C.raised },
  dropTitle: { color: C.text, fontFamily: F.semi, fontSize: 14 },
  dropSub: { color: C.muted, fontFamily: F.reg, fontSize: 12, marginTop: 2 },

  /* fields */
  fieldRow: { marginBottom: 16 },
  label: { color: C.muted, fontFamily: F.med, fontSize: 12, marginBottom: 8, marginLeft: 2 },
  inputWrap: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: C.input,
    borderWidth: 1,
    borderColor: C.border,
  },
  inputWrapFocused: { borderColor: C.orange, backgroundColor: '#11110f' },
  inputWrapReadOnly: { backgroundColor: C.raised, borderColor: C.hairline },
  input: { flex: 1, height: '100%', color: C.text, fontFamily: F.med, fontSize: 14, padding: 0 },
  inputReadOnly: { color: C.orangeLight },

  /* viewer */
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' },
  viewerScroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  viewerClose: {
    position: 'absolute',
    top: 54,
    right: 20,
    zIndex: 5,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.border,
  },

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

  /* error state */
  errorIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  errorTitle: { color: C.text, fontFamily: F.bold, fontSize: 17, marginTop: 16, marginBottom: 6 },
  errorText: { color: C.muted, fontFamily: F.reg, fontSize: 13, textAlign: 'center', lineHeight: 20 },
  retryBtn: {
    marginTop: 18,
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  retryText: { color: C.orangeLight, fontFamily: F.semi, fontSize: 13 },
});