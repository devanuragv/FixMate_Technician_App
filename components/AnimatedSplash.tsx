import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, Text, View } from 'react-native';
import {
  useFonts,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_800ExtraBold,
} from '@expo-google-fonts/poppins';

/**
 * Place at: components/AnimatedSplash.tsx  (project root, next to Logo.tsx etc.)
 *
 * Self-contained: uses the same colors/fonts as the technician dashboard,
 * so it does not depend on theme.js / constants/theme.ts.
 */

const { width, height } = Dimensions.get('window');
const BUBBLE_SIZE = Math.sqrt(width * width + height * height) * 1.3; // covers the full screen once scaled in

const C = {
  bg: '#0b0b0e',
  orange: '#ff7a00',
  orangeLight: '#ffa04d',
  orangeSoft: 'rgba(255,122,0,0.12)',
  orangeBorder: 'rgba(255,122,0,0.30)',
  white: '#ffffff',
  muted: '#85858f',
};

const F = {
  med: 'Poppins_500Medium',
  semi: 'Poppins_600SemiBold',
  black: 'Poppins_800ExtraBold',
};

type Props = {
  /** Called once the intro has fully finished (including the fade-out). */
  onFinish: () => void;
};

// Technician-themed symbols; the last one is the one the animation settles on.
const TOOL_EMOJIS = ['🔧', '🪛', '⚡', '🛠️'];

/**
 * Plays once when the app opens:
 * tool emojis quick-swap and settle -> wordmark rises in -> orange bubble pops and fades ->
 * accent line draws -> "TECHNICIAN" pill + tagline fade in -> brief hold -> fade out -> onFinish().
 */
export default function AnimatedSplash({ onFinish }: Props) {
  const [fontsLoaded, fontError] = useFonts({
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_800ExtraBold,
  });
  const ready = fontsLoaded || !!fontError;

  const [iconIndex, setIconIndex] = useState(0);

  const markScale = useRef(new Animated.Value(0)).current;
  const markRotate = useRef(new Animated.Value(0)).current;
  const iconOpacity = useRef(new Animated.Value(1)).current;
  const iconPop = useRef(new Animated.Value(1)).current;
  const wordOpacity = useRef(new Animated.Value(0)).current;
  const wordTranslate = useRef(new Animated.Value(14)).current;
  const bubbleScale = useRef(new Animated.Value(0)).current;
  const bubbleOpacity = useRef(new Animated.Value(0)).current;
  const lineScale = useRef(new Animated.Value(0)).current;
  const badgeOpacity = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return; // wait for Poppins so the wordmark never flashes in a fallback font

    const swapTo = (idx: number, done: () => void) => {
      Animated.timing(iconOpacity, { toValue: 0, duration: 100, easing: Easing.in(Easing.ease), useNativeDriver: true }).start(() => {
        if (!mounted.current) return;
        setIconIndex(idx);
        Animated.parallel([
          Animated.timing(iconOpacity, { toValue: 1, duration: 120, easing: Easing.out(Easing.ease), useNativeDriver: true }),
          Animated.sequence([
            Animated.timing(iconPop, { toValue: 1.15, duration: 70, useNativeDriver: true }),
            Animated.timing(iconPop, { toValue: 1, duration: 80, useNativeDriver: true }),
          ]),
        ]).start(() => {
          if (!mounted.current) return;
          done();
        });
      });
    };

    const runCycle = (idx: number) => {
      if (idx >= TOOL_EMOJIS.length) {
        runRest();
        return;
      }
      swapTo(idx, () => runCycle(idx + 1));
    };

    const runRest = () => {
      Animated.sequence([
        // wordmark rises + fades in
        Animated.parallel([
          Animated.timing(wordOpacity, { toValue: 1, duration: 120, easing: Easing.out(Easing.ease), useNativeDriver: true }),
          Animated.timing(wordTranslate, { toValue: 0, duration: 120, easing: Easing.out(Easing.ease), useNativeDriver: true }),
        ]),
        // orange bubble pops in behind the wordmark, then dissolves outward
        Animated.sequence([
          Animated.parallel([
            Animated.timing(bubbleOpacity, { toValue: 0.18, duration: 140, easing: Easing.out(Easing.ease), useNativeDriver: true }),
            Animated.timing(bubbleScale, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(bubbleOpacity, { toValue: 0, duration: 260, easing: Easing.in(Easing.ease), useNativeDriver: true }),
            Animated.timing(bubbleScale, { toValue: 1.6, duration: 260, easing: Easing.in(Easing.ease), useNativeDriver: true }),
          ]),
        ]),
        Animated.timing(lineScale, { toValue: 1, duration: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.parallel([
          Animated.timing(badgeOpacity, { toValue: 1, duration: 140, useNativeDriver: true }),
          Animated.timing(taglineOpacity, { toValue: 1, duration: 140, useNativeDriver: true }),
        ]),
        Animated.delay(350),
        Animated.timing(screenOpacity, { toValue: 0, duration: 220, easing: Easing.in(Easing.ease), useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (finished && mounted.current) onFinish();
      });
    };

    // initial mark scales + settles in, then the emoji cycle begins
    Animated.parallel([
      Animated.timing(markScale, { toValue: 1, duration: 120, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      Animated.timing(markRotate, { toValue: 1, duration: 120, easing: Easing.out(Easing.ease), useNativeDriver: true }),
    ]).start(() => {
      if (!mounted.current) return;
      runCycle(1); // index 0 is already showing as the initial symbol
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const rotateDeg = markRotate.interpolate({ inputRange: [0, 1], outputRange: ['-16deg', '0deg'] });

  // Until fonts are ready, show only the plain background (same color as the native splash).
  if (!ready) return <View style={styles.container} />;

  return (
    <Animated.View style={[styles.container, { opacity: screenOpacity }]}>
      <Animated.View
        pointerEvents="none"
        style={[styles.bubble, { opacity: bubbleOpacity, transform: [{ scale: bubbleScale }] }]}
      />

      <Animated.View
        style={{
          transform: [{ scale: Animated.multiply(markScale, iconPop) }, { rotate: rotateDeg }],
          opacity: iconOpacity,
          marginBottom: 14,
        }}
      >
        <Text style={styles.iconEmoji}>{TOOL_EMOJIS[iconIndex]}</Text>
      </Animated.View>

      <View style={styles.wordWrap}>
        <Animated.Text
          style={[styles.wordmark, { opacity: wordOpacity, transform: [{ translateY: wordTranslate }] }]}
        >
          FixMate
        </Animated.Text>
      </View>

      <Animated.View style={[styles.line, { transform: [{ scaleX: lineScale }] }]} />

      {/* tells technicians apart from the customer app at a glance */}
      <Animated.View style={[styles.badge, { opacity: badgeOpacity }]}>
        <Text style={styles.badgeText}>TECHNICIAN</Text>
      </Animated.View>

      <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>
        Your skills. Your jobs. Your earnings.
      </Animated.Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconEmoji: {
    fontSize: 40,
  },
  wordWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    position: 'absolute',
    top: (height - BUBBLE_SIZE) / 2,
    left: (width - BUBBLE_SIZE) / 2,
    width: BUBBLE_SIZE,
    height: BUBBLE_SIZE,
    borderRadius: BUBBLE_SIZE / 2,
    backgroundColor: C.orange,
  },
  wordmark: {
    color: C.white,
    fontFamily: F.black,
    fontSize: 30,
    lineHeight: 42,
    letterSpacing: -0.5,
  },
  line: {
    width: Math.min(width * 0.28, 110),
    height: 3,
    borderRadius: 2,
    backgroundColor: C.orange,
    marginTop: 8,
  },
  badge: {
    marginTop: 16,
    paddingHorizontal: 14,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  badgeText: {
    color: C.orangeLight,
    fontFamily: F.semi,
    fontSize: 10.5,
    lineHeight: 16,
    letterSpacing: 1.6,
  },
  tagline: {
    color: C.muted,
    fontFamily: F.med,
    fontSize: 12.5,
    lineHeight: 20,
    marginTop: 12,
    letterSpacing: 0.2,
  },
});