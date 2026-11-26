import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  API_URL,
  AuthField,
  HandymanCharacter,
  InAppToast,
  useToast,
  a,
} from '../../components/technician-auth';

const SERVICES = [
  'Painter',
  'Electrician',
  'Plumber',
  'Carpenter',
  'AC Repair',
  'Appliance Repair',
  'Cleaner',
  'Mechanic',
  'Pest Control',
  'CCTV Repair',
  'Lock Repair',
  'Housemaid',
];

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const UPLOAD_TIMEOUT_MS = 60000;

type Photo = {
  uri: string;
  type: string;
  file?: any; // web only
};

const INITIAL_FORM = {
  name: '',
  email: '',
  password: '',
  phone: '',
  serviceType: '',
  city: '',
  state: '',
  pincode: '',
};

type FormKey = keyof typeof INITIAL_FORM;

// fallback when the picker doesn't report a mime type
const typeFromUri = (uri: string) => {
  if (/\.png$/i.test(uri)) return 'image/png';
  if (/\.webp$/i.test(uri)) return 'image/webp';
  if (/\.jpe?g$/i.test(uri)) return 'image/jpeg';
  return '';
};

// keep a 10-digit number; also handles a pasted "+91 98765 43210"
const cleanPhone = (value: string) => {
  let digits = value.replace(/\D/g, '');
  if (digits.length >= 12 && digits.startsWith('91')) digits = digits.slice(2);
  return digits.slice(0, 10);
};

const appendPhoto = (body: FormData, field: string, photo: Photo) => {
  if (Platform.OS === 'web' && photo.file) {
    body.append(field, photo.file);
    return;
  }
  const ext = photo.type === 'image/jpeg' ? 'jpg' : photo.type.split('/')[1];
  body.append(field, { uri: photo.uri, name: `${field}.${ext}`, type: photo.type } as any);
};

// XMLHttpRequest handles React Native file uploads reliably and supports a timeout.
// Content-Type is not set on purpose: it must include the multipart boundary.
const postForm = (url: string, body: FormData) =>
  new Promise<{ status: number; data: any }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    xhr.onload = () => {
      let data: any = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {}
      resolve({ status: xhr.status, data });
    };
    xhr.onerror = () => reject(new Error('Cannot reach server. Check your connection.'));
    xhr.ontimeout = () =>
      reject(new Error('The upload took too long. Try logging in before signing up again.'));
    xhr.send(body);
  });

export default function SignupScreen() {
  const router = useRouter();
  const { toast, showToast } = useToast();

  const [form, setForm] = useState(INITIAL_FORM);
  const [profilePhoto, setProfilePhoto] = useState<Photo | null>(null);
  const [govtId, setGovtId] = useState<Photo | null>(null);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const navTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (navTimer.current) clearTimeout(navTimer.current);
    };
  }, []);

  const update = (field: FormKey) => (value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const goToLogin = () => router.replace('/login' as any);

  const pickImage = async (setPhoto: (p: Photo) => void, square: boolean) => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: square,
        aspect: square ? [1, 1] : undefined,
        quality: 0.7, // smaller file, faster upload
      });
      if (result.canceled) return;

      const asset: any = result.assets[0];
      const type: string = asset.mimeType || typeFromUri(asset.uri);

      if (!ALLOWED_TYPES.includes(type)) {
        showToast('Only JPG, PNG or WebP images are allowed', 'warning');
        return;
      }
      if (asset.fileSize && asset.fileSize > MAX_BYTES) {
        showToast('Image must be 5 MB or smaller', 'warning');
        return;
      }

      setPhoto({ uri: asset.uri, type, file: asset.file });
    } catch {
      showToast('Could not open your photos', 'error');
    }
  };

  const validate = () => {
    if (Object.values(form).some((v) => !v.trim())) return 'Fill in all the fields';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return 'Enter a valid email';
    if (form.password.length < 6) return 'Password must be at least 6 characters';
    if (form.phone.length !== 10) return 'Enter a 10-digit phone number';
    if (form.pincode.length !== 6) return 'Enter a 6-digit pincode';
    if (!profilePhoto) return 'Add your profile photo';
    if (!govtId) return 'Add your government ID';
    return null;
  };

  const handleSignup = async () => {
    if (loading || done) return;

    const problem = validate();
    if (problem) {
      showToast(problem, 'warning');
      return;
    }

    setLoading(true);
    try {
      const body = new FormData();
      body.append('name', form.name.trim());
      body.append('email', form.email.trim().toLowerCase());
      body.append('password', form.password);
      body.append('phone', form.phone);
      body.append('serviceType', form.serviceType);
      body.append('city', form.city.trim());
      body.append('state', form.state.trim());
      body.append('pincode', form.pincode);
      appendPhoto(body, 'profilePhoto', profilePhoto!);
      appendPhoto(body, 'govtId', govtId!);

      // Backend: app.use("/api/technician-auth") + router.post("/signup")
      const { status, data } = await postForm(`${API_URL}/technician-auth/signup`, body);

      if (status >= 200 && status < 300 && data.success) {
        setDone(true);
        showToast('Account created. You can log in after admin approval.', 'success');
        navTimer.current = setTimeout(goToLogin, 2500);
      } else {
        showToast(data.error || data.message || 'Signup failed', 'error');
      }
    } catch (e: any) {
      showToast(e?.message || 'Cannot reach server', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={a.screen}>
      <InAppToast visible={toast.visible} message={toast.message} kind={toast.kind} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={a.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <HandymanCharacter />

          <View style={a.card}>
            <View style={a.tag}>
              <Text style={a.tagText}>TECHNICIAN PORTAL</Text>
            </View>
            <Text style={a.title}>Create account</Text>
            <Text style={a.subtitle}>Sign up to receive service jobs near you.</Text>

            <View style={a.group}>
              <Text style={a.label}>Full name</Text>
              <AuthField
                icon="person-outline"
                value={form.name}
                onChangeText={update('name')}
                placeholder="Enter your full name"
              />
            </View>

            <View style={a.group}>
              <Text style={a.label}>Email</Text>
              <AuthField
                icon="mail-outline"
                value={form.email}
                onChangeText={update('email')}
                placeholder="you@example.com"
                keyboardType="email-address"
              />
            </View>

            <View style={a.group}>
              <Text style={a.label}>Password</Text>
              <AuthField
                icon="lock-closed-outline"
                value={form.password}
                onChangeText={update('password')}
                placeholder="At least 6 characters"
                secure
              />
            </View>

            <View style={a.group}>
              <Text style={a.label}>Phone number</Text>
              <AuthField
                icon="call-outline"
                value={form.phone}
                onChangeText={(v: string) => update('phone')(cleanPhone(v))}
                placeholder="10-digit mobile number"
                keyboardType="phone-pad"
              />
            </View>

            <View style={a.group}>
              <Text style={a.label}>Service type</Text>
              <Pressable
                style={[s.select, serviceOpen && s.selectOpen]}
                onPress={() => setServiceOpen(true)}
              >
                <Ionicons name="construct-outline" size={18} color="#8e929e" />
                <Text style={[s.selectText, !form.serviceType && s.placeholder]}>
                  {form.serviceType || 'Select your service'}
                </Text>
                <Ionicons name="chevron-down" size={18} color="#8e929e" />
              </Pressable>
            </View>

            <View style={a.group}>
              <Text style={a.label}>City</Text>
              <AuthField
                icon="business-outline"
                value={form.city}
                onChangeText={update('city')}
                placeholder="Enter your city"
              />
            </View>

            <View style={a.group}>
              <Text style={a.label}>State</Text>
              <AuthField
                icon="location-outline"
                value={form.state}
                onChangeText={update('state')}
                placeholder="Enter your state"
              />
            </View>

            <View style={a.group}>
              <Text style={a.label}>Pincode</Text>
              <AuthField
                icon="mail-open-outline"
                value={form.pincode}
                onChangeText={(v: string) => update('pincode')(v.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit pincode"
                keyboardType="number-pad"
              />
            </View>

            <View style={a.group}>
              <Text style={a.label}>Profile photo</Text>
              <UploadBox
                photo={profilePhoto}
                icon="camera-outline"
                title="Choose profile photo"
                hint="Clear photo of your face · JPG, PNG or WebP · max 5 MB"
                onPress={() => pickImage(setProfilePhoto, true)}
              />
            </View>

            <View style={a.group}>
              <Text style={a.label}>Government ID proof</Text>
              <UploadBox
                photo={govtId}
                icon="card-outline"
                title="Choose ID image"
                hint="Aadhaar, PAN, Driving Licence, Voter ID, etc. · max 5 MB · Cannot be changed after signup"
                onPress={() => pickImage(setGovtId, false)}
              />
            </View>

            <TouchableOpacity
              style={[a.primary, (loading || done) && a.disabled]}
              onPress={handleSignup}
              disabled={loading || done}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#080808" />
              ) : (
                <>
                  <Text style={a.primaryText}>{done ? 'Account created' : 'Create account'}</Text>
                  <Text style={a.primaryArrow}>→</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={a.switchRow} onPress={goToLogin} disabled={loading}>
              <Text style={a.switchLink}>Already have an account? Log in</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* service picker */}
      <Modal
        transparent
        visible={serviceOpen}
        animationType="fade"
        onRequestClose={() => setServiceOpen(false)}
      >
        <View style={s.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setServiceOpen(false)} />
          <View style={s.menu}>
            <Text style={s.menuTitle}>Select your service</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              {SERVICES.map((service) => {
                const selected = service === form.serviceType;
                return (
                  <Pressable
                    key={service}
                    style={[s.option, selected && s.optionSelected]}
                    onPress={() => {
                      update('serviceType')(service);
                      setServiceOpen(false);
                    }}
                  >
                    <Text style={[s.optionText, selected && s.optionTextSelected]}>{service}</Text>
                    {selected ? <Ionicons name="checkmark" size={18} color="#ff7100" /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function UploadBox({
  photo,
  icon,
  title,
  hint,
  onPress,
}: {
  photo: Photo | null;
  icon: 'camera-outline' | 'card-outline';
  title: string;
  hint: string;
  onPress: () => void;
}) {
  return (
    <>
      <Pressable style={s.upload} onPress={onPress}>
        {photo ? (
          <Image source={{ uri: photo.uri }} style={s.preview} />
        ) : (
          <View style={s.uploadIcon}>
            <Ionicons name={icon} size={22} color="#ff7100" />
          </View>
        )}
        <Text style={s.uploadText}>{photo ? 'Image added. Tap to change' : title}</Text>
      </Pressable>
      <Text style={s.hint}>{hint}</Text>
    </>
  );
}

const s = StyleSheet.create({
  select: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#292932',
    backgroundColor: '#0d0d12',
  },
  selectOpen: { borderColor: '#ff7100' },
  selectText: { flex: 1, color: '#ffffff', fontSize: 14 },
  placeholder: { color: '#656873' },

  upload: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 13,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,113,0,0.6)',
    backgroundColor: 'rgba(255,113,0,0.06)',
  },
  uploadIcon: {
    width: 52,
    height: 52,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,113,0,0.10)',
  },
  preview: { width: 52, height: 52, borderRadius: 10 },
  uploadText: { flex: 1, color: '#ffffff', fontSize: 13, fontWeight: '600' },
  hint: { marginTop: 6, color: '#8f929d', fontSize: 12, lineHeight: 18 },

  modalRoot: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  menu: {
    maxHeight: '75%',
    padding: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#292932',
    backgroundColor: '#111116',
  },
  menuTitle: { color: '#ffffff', fontSize: 16, fontWeight: '700', padding: 12 },
  option: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  optionSelected: { backgroundColor: 'rgba(255,113,0,0.14)' },
  optionText: { color: '#e4e4e8', fontSize: 14 },
  optionTextSelected: { color: '#ff7100', fontWeight: '600' },
});