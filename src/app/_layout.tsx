import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { colors } from '../../constants/theme';
import { AvailabilityProvider } from '../context/availability';
import AnimatedSplash from '../../components/AnimatedSplash';

export default function RootLayout() {
  const [showSplash, setShowSplash] = useState(true);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <AvailabilityProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            headerStyle: { backgroundColor: colors.surface },
            headerTintColor: colors.text,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          {/* (drawer) = main app. The screens below open on top of it. */}
          <Stack.Screen name="job-details" options={{ headerShown: true, title: 'Job Details' }} />
          <Stack.Screen name="job-status-update" options={{ headerShown: true, title: 'Update Status' }} />
          <Stack.Screen name="chat" options={{ headerShown: true, title: 'Chat with Customer' }} />
          <Stack.Screen name="navigation-map" options={{ headerShown: true, title: 'Directions' }} />
        </Stack>

        {/* intro animation: plays once when the technician opens the app, then removes itself */}
        {showSplash && (
          <View style={StyleSheet.absoluteFill}>
            <AnimatedSplash onFinish={() => setShowSplash(false)} />
          </View>
        )}
      </AvailabilityProvider>
    </GestureHandlerRootView>
  );
}