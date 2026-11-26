import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  API_URL,
  AuthField,
  HandymanCharacter,
  InAppToast,
  useToast,
  a,
} from '../../components/technician-auth';

// Same keys the drawer layout reads
const TOKEN_KEY = 'technicianToken';
const TECH_KEY = 'technician';

export default function LoginScreen() {
  const router = useRouter();
  const { toast, showToast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      showToast('Enter your email and password', 'warning');
      return;
    }
    setLoading(true);
    try {
      // Backend: app.use("/api/technician-auth") + router.post("/login")
      const res = await fetch(`${API_URL}/technician-auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });
      const data = await res.json();

      if (res.ok && data.success && data.token && data.technician) {
        await AsyncStorage.setItem(TOKEN_KEY, data.token);
        await AsyncStorage.setItem(TECH_KEY, JSON.stringify(data.technician));
        showToast('Login successful', 'success');
        router.replace('/(drawer)/dashboard' as any);
      } else {
        showToast(data.message || 'Invalid credentials', 'error');
      }
    } catch {
      showToast('Cannot reach server. Check your internet.', 'error');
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
            <Text style={a.title}>Welcome back</Text>
            <Text style={a.subtitle}>Log in to manage your jobs and earnings.</Text>

            <View style={a.group}>
              <Text style={a.label}>Email</Text>
              <AuthField
                icon="mail-outline"
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                keyboardType="email-address"
              />
            </View>

            <View style={a.group}>
              <Text style={a.label}>Password</Text>
              <AuthField
                icon="lock-closed-outline"
                value={password}
                onChangeText={setPassword}
                placeholder="Enter your password"
                secure
              />
            </View>

            <TouchableOpacity
              style={[a.primary, loading && a.disabled]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#080808" />
              ) : (
                <>
                  <Text style={a.primaryText}>Log in</Text>
                  <Text style={a.primaryArrow}>→</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={a.switchRow}
              onPress={() => router.push('/forgot-password' as any)}
            >
              <Text style={a.switchLink}>Forgot password?</Text>
            </TouchableOpacity>
            <TouchableOpacity
  style={a.switchRow}
  onPress={() => router.push('/signup' as any)}
>
  <Text style={a.switchLink}>New to FixMate? Create account</Text>
</TouchableOpacity>

          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}