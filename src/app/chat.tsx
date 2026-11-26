import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  useFonts,
} from '@expo-google-fonts/poppins';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { io, type Socket } from 'socket.io-client';

/* ====================== CONFIG ====================== */

// local server (set EXPO_PUBLIC_API_URL in .env to override)
import { API_URL, SOCKET_URL } from '../../constants/server';
// socket.io runs on the server root, not under /api
const TOKEN_KEY = 'technicianToken';
const SEND_TIMEOUT_MS = 10000;
const ASSISTANT_TIMEOUT_MS = 30000;

const BOOKING_REPLIES = ['I’m on my way', 'I’ve arrived', 'Running 10 minutes late'];
const ASSISTANT_REPLIES = [
  'What is the service guarantee?',
  'How does cancellation work?',
  'How do I contact support?',
];

const F = {
  reg: 'Poppins_400Regular',
  med: 'Poppins_500Medium',
  semi: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
};

const C = {
  bg: '#0a0a0d',
  card: '#121217',
  raised: '#17171e',
  border: '#23232b',
  text: '#f5f5f7',
  muted: '#8b8b97',
  orange: '#ff7a00',
  orangeSoft: 'rgba(255,122,0,0.10)',
  orangeBorder: 'rgba(255,122,0,0.25)',
  success: '#4ade80',
  amber: '#fbbf24',
  amberSoft: 'rgba(251,191,36,0.10)',
  amberBorder: 'rgba(251,191,36,0.25)',
  dark: '#0a0a0d',
};

/* ====================== TYPES + HELPERS ====================== */

type Bubble = { id: string; text: string; mine: boolean; time?: string };

type BookingMessage = {
  id: string;
  senderId: string;
  senderRole: 'customer' | 'technician';
  text: string;
  createdAt: any;
};

type AssistantMessage = { id: string; role: 'user' | 'assistant'; content: string };

// history sends a Firestore timestamp object, live messages send an ISO string
const toMillis = (v: any): number => {
  if (!v) return 0;
  const seconds = v._seconds ?? v.seconds;
  if (typeof seconds === 'number') return seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
};

const fmtClock = (v: any) => {
  const ms = toMillis(v);
  if (!ms) return '';
  const d = new Date(ms);
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h >= 12 ? 'PM' : 'AM'}`;
};

// combine without duplicates, oldest first
const mergeMessages = (current: BookingMessage[], incoming: BookingMessage[]) => {
  const byId = new Map(current.map((m) => [m.id, m]));
  incoming.forEach((m) => byId.set(m.id, m));
  return Array.from(byId.values()).sort((x, y) => toMillis(x.createdAt) - toMillis(y.createdAt));
};

const first = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) || '';

/* ====================== SCREEN ====================== */

// Open with ?bookingId=... to chat with the customer, otherwise the assistant is shown
export default function ChatScreen() {
  const params = useLocalSearchParams<{ bookingId?: string; customerName?: string }>();
  const bookingId = first(params.bookingId);
  const customerName = first(params.customerName);

  const [fontsLoaded] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
  });

  // distance from the top of the window (header height), needed to avoid the keyboard
  const [offset, setOffset] = useState(0);

  if (!fontsLoaded) {
    return (
      <View style={[s.screen, s.center]}>
        <ActivityIndicator color={C.orange} />
      </View>
    );
  }

  return (
    <View
      style={s.screen}
      onLayout={(event) => setOffset(event.nativeEvent.layout.y || 0)}
    >
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={offset}>
        {bookingId ? (
          <BookingChat key={bookingId} bookingId={bookingId} customerName={customerName} />
        ) : (
          <AssistantChat />
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

/* ====================== CUSTOMER CHAT (socket.io) ====================== */

function BookingChat({ bookingId, customerName }: { bookingId: string; customerName: string }) {
  const router = useRouter();

  const [messages, setMessages] = useState<BookingMessage[]>([]);
  const [status, setStatus] = useState<'connecting' | 'ready' | 'offline'>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [attempt, setAttempt] = useState(0); // bump to reconnect

  const socketRef = useRef<Socket | null>(null);
  const pendingText = useRef<string | null>(null);
  const sendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ends the current send; `restore` puts the text back in the input
  const finishSend = useCallback((restore: boolean) => {
    const text = pendingText.current;
    if (text === null) return;
    pendingText.current = null;
    if (sendTimer.current) clearTimeout(sendTimer.current);
    setSending(false);
    if (restore) setDraft((d) => d || text);
  }, []);

  // connected only while this screen is visible
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      let socket: Socket | null = null;
      setStatus('connecting');
      setError(null);

      (async () => {
        const token = await AsyncStorage.getItem(TOKEN_KEY);
        if (cancelled) return;
        if (!token) {
          router.replace('/login' as any);
          return;
        }

        socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket'] });
        socketRef.current = socket;

        // runs again after every reconnect, so the room is re-joined
        socket.on('connect', () => socket?.emit('join_chat', { bookingId }));

        socket.on('chat_history', (data: { bookingId: string; messages: BookingMessage[] }) => {
          if (data.bookingId !== bookingId) return;
          setMessages((prev) => mergeMessages(prev, data.messages || []));
        });

        socket.on('chat_joined', () => {
          setStatus('ready');
          setError(null);
        });

        socket.on('new_message', (data: { bookingId: string; message: BookingMessage }) => {
          if (data.bookingId !== bookingId) return;
          setMessages((prev) => mergeMessages(prev, [data.message]));
          // our own message came back, so it was saved
          if (
            data.message.senderRole === 'technician' &&
            data.message.text === pendingText.current
          ) {
            finishSend(false);
          }
        });

        socket.on('chat_error', (data: { message?: string }) => {
          setError(data?.message || 'Something went wrong.');
          finishSend(true);
          // an error before joining means the chat never opened
          setStatus((st) => (st === 'connecting' ? 'offline' : st));
        });

        socket.on('connect_error', (err) => {
          setStatus('offline');
          setError(
            err.message === 'Socket authentication failed.'
              ? 'Your session has expired. Please log in again.'
              : 'Cannot reach the chat server.',
          );
        });

        socket.on('disconnect', () => {
          finishSend(true);
          setStatus('offline');
        });
      })();

      return () => {
        cancelled = true;
        socket?.removeAllListeners();
        socket?.disconnect();
        socketRef.current = null;
        finishSend(true);
      };
    }, [bookingId, attempt, finishSend, router]),
  );

  const send = (value: string) => {
    const text = value.trim();
    const socket = socketRef.current;
    if (!text || !socket || status !== 'ready' || pendingText.current !== null) return;

    pendingText.current = text;
    setSending(true);
    setError(null);
    if (value === draft) setDraft('');
    socket.emit('send_message', { bookingId, text });

    sendTimer.current = setTimeout(() => {
      finishSend(true);
      setError('Message not confirmed. Check the chat before sending it again.');
    }, SEND_TIMEOUT_MS);
  };

  const bubbles: Bubble[] = messages.map((m) => ({
    id: m.id,
    text: m.text,
    mine: m.senderRole === 'technician',
    time: fmtClock(m.createdAt),
  }));

  return (
    <>
      <ChatHeader
        icon="person"
        title={customerName || 'Customer'}
        subtitle={
          status === 'ready' ? 'Connected' : status === 'connecting' ? 'Connecting…' : 'Not connected'
        }
        subtitleColor={status === 'ready' ? C.success : C.muted}
        actionLabel="Assistant"
        onAction={() => router.setParams({ bookingId: '', customerName: '' })}
      />

      {error || status === 'offline' ? (
        <Banner
          text={error || 'Connection lost. Reconnecting…'}
          onRetry={status === 'offline' ? () => setAttempt((n) => n + 1) : undefined}
        />
      ) : null}

      <MessageList
        messages={bubbles}
        loading={status === 'connecting' && messages.length === 0}
        emptyTitle={status === 'ready' ? 'No messages yet' : 'Chat unavailable'}
        emptyText={
          status === 'ready'
            ? 'Send a message to update your customer.'
            : 'Messages will appear once you are connected.'
        }
      />

      <Composer
        value={draft}
        onChange={setDraft}
        onSend={() => send(draft)}
        onQuick={send}
        quickReplies={BOOKING_REPLIES}
        disabled={status !== 'ready'}
        busy={sending}
        placeholder="Message your customer"
      />
    </>
  );
}

/* ====================== FIXMATE ASSISTANT (REST) ====================== */

function AssistantChat() {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      ctrlRef.current?.abort();
    };
  }, []);

  const ask = async (history: AssistantMessage[]) => {
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const timer = setTimeout(() => ctrl.abort(), ASSISTANT_TIMEOUT_MS);
    setBusy(true);
    setError(null);

    try {
      // Backend: app.use("/api/chat") + router.post("/")
      const res = await fetch(`${API_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: history.slice(-20).map(({ role, content }) => ({ role, content })),
        }),
        signal: ctrl.signal,
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Unable to get a reply');

      if (!alive.current) return;
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', content: data.reply },
      ]);
    } catch (e: any) {
      if (!alive.current) return;
      setError(
        ctrl.signal.aborted
          ? 'The reply is taking too long.'
          : e?.message || 'Cannot reach the server.',
      );
    } finally {
      clearTimeout(timer);
      if (alive.current) setBusy(false);
    }
  };

  const send = (value: string) => {
    const content = value.trim();
    if (!content || busy) return;
    const next: AssistantMessage[] = [
      ...messages,
      { id: `u-${Date.now()}`, role: 'user', content },
    ];
    setMessages(next);
    if (value === draft) setDraft('');
    ask(next);
  };

  return (
    <>
      <ChatHeader
        icon="sparkles"
        title="FixMate Assistant"
        subtitle={busy ? 'Typing…' : 'Ask about services and policies'}
      />

      {error ? <Banner text={error} onRetry={() => ask(messages)} /> : null}

      <MessageList
        messages={messages.map((m) => ({ id: m.id, text: m.content, mine: m.role === 'user' }))}
        typing={busy}
        emptyTitle="How can I help?"
        emptyText="Ask a question or pick one below."
      />

      <Composer
        value={draft}
        onChange={setDraft}
        onSend={() => send(draft)}
        onQuick={send}
        quickReplies={messages.length === 0 ? ASSISTANT_REPLIES : []}
        busy={busy}
        placeholder="Type your question"
      />
    </>
  );
}

/* ====================== COMPONENTS ====================== */

function ChatHeader({
  icon,
  title,
  subtitle,
  subtitleColor = C.muted,
  actionLabel,
  onAction,
}: {
  icon: 'person' | 'sparkles';
  title: string;
  subtitle: string;
  subtitleColor?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={s.header}>
      <View style={s.avatar}>
        <Ionicons name={icon} size={20} color={C.orange} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[s.subtitle, { color: subtitleColor }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {actionLabel ? (
        <Pressable onPress={onAction} hitSlop={8} style={s.headerBtn}>
          <Text style={s.headerBtnText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Banner({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <View style={s.banner}>
      <Ionicons name="alert-circle" size={18} color={C.amber} />
      <Text style={s.bannerText}>{text}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} hitSlop={8} style={s.headerBtn}>
          <Text style={s.headerBtnText}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function MessageList({
  messages,
  loading,
  typing,
  emptyTitle,
  emptyText,
}: {
  messages: Bubble[];
  loading?: boolean;
  typing?: boolean;
  emptyTitle: string;
  emptyText: string;
}) {
  if (loading) {
    return (
      <View style={[s.flex, s.center]}>
        <ActivityIndicator color={C.orange} />
      </View>
    );
  }

  if (messages.length === 0) {
    return (
      <View style={[s.flex, s.center, { padding: 32 }]}>
        <Ionicons name="chatbubbles-outline" size={40} color={C.orange} />
        <Text style={s.emptyTitle}>{emptyTitle}</Text>
        <Text style={s.emptyText}>{emptyText}</Text>
      </View>
    );
  }

  // inverted list keeps the newest message in view
  return (
    <FlatList
      style={s.flex}
      inverted
      data={[...messages].reverse()}
      keyExtractor={(m) => m.id}
      contentContainerStyle={s.listContent}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        typing ? (
          <View style={[s.bubble, s.theirs]}>
            <ActivityIndicator size="small" color={C.orange} />
          </View>
        ) : undefined
      }
      renderItem={({ item }) => (
        <View style={[s.bubble, item.mine ? s.mine : s.theirs]}>
          <Text style={[s.msgText, item.mine && s.msgTextMine]} selectable>
            {item.text}
          </Text>
          {item.time ? (
            <Text style={[s.time, item.mine && s.timeMine]}>{item.time}</Text>
          ) : null}
        </View>
      )}
    />
  );
}

function Composer({
  value,
  onChange,
  onSend,
  onQuick,
  quickReplies,
  disabled,
  busy,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onQuick: (v: string) => void;
  quickReplies: string[];
  disabled?: boolean;
  busy?: boolean;
  placeholder: string;
}) {
  const insets = useSafeAreaInsets();
  const blocked = !!disabled || !!busy;
  const canSend = !blocked && value.trim().length > 0;

  return (
    <View style={[s.composer, { paddingBottom: 10 + insets.bottom }]}>
      {quickReplies.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.quickRow}
        >
          {quickReplies.map((q) => (
            <Pressable
              key={q}
              onPress={() => onQuick(q)}
              disabled={blocked}
              style={[s.quick, blocked && { opacity: 0.5 }]}
            >
              <Text style={s.quickText}>{q}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <View style={s.inputRow}>
        <TextInput
          style={s.input}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={C.muted}
          multiline
          maxLength={1000}
        />
        <Pressable
          onPress={onSend}
          disabled={!canSend}
          accessibilityLabel="Send message"
          style={[s.sendBtn, !canSend && { opacity: 0.5 }]}
        >
          {busy ? (
            <ActivityIndicator color={C.dark} />
          ) : (
            <Ionicons name="send" size={18} color={C.dark} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

/* ======================== STYLES ======================== */

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    backgroundColor: C.card,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  title: { color: C.text, fontFamily: F.bold, fontSize: 16 },
  subtitle: { fontFamily: F.med, fontSize: 12 },
  headerBtn: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.border,
  },
  headerBtnText: { color: C.text, fontFamily: F.semi, fontSize: 12 },

  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    margin: 12,
    marginBottom: 0,
    padding: 10,
    borderRadius: 14,
    backgroundColor: C.amberSoft,
    borderWidth: 1,
    borderColor: C.amberBorder,
  },
  bannerText: { flex: 1, color: C.text, fontFamily: F.med, fontSize: 12, lineHeight: 18 },

  listContent: { padding: 16, gap: 8 },
  bubble: { maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
  mine: { alignSelf: 'flex-end', backgroundColor: C.orange, borderBottomRightRadius: 6 },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.border,
    borderBottomLeftRadius: 6,
  },
  msgText: { color: C.text, fontFamily: F.reg, fontSize: 14, lineHeight: 21 },
  msgTextMine: { color: C.dark, fontFamily: F.med },
  time: { alignSelf: 'flex-end', marginTop: 2, color: C.muted, fontFamily: F.reg, fontSize: 10 },
  timeMine: { color: 'rgba(10,10,13,0.65)' },

  emptyTitle: { marginTop: 14, marginBottom: 6, color: C.text, fontFamily: F.bold, fontSize: 17 },
  emptyText: {
    color: C.muted,
    fontFamily: F.reg,
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
  },

  composer: {
    gap: 10,
    paddingTop: 10,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: C.border,
    backgroundColor: C.card,
  },
  quickRow: { gap: 8 },
  quick: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
  },
  quickText: { color: C.orange, fontFamily: F.med, fontSize: 12 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bg,
    color: C.text,
    fontFamily: F.reg,
    fontSize: 14,
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.orange,
  },
});