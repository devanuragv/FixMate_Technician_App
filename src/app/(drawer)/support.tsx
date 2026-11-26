import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// 👇 change these to your real details
const SUPPORT_EMAIL = 'support@fixmate.com';
const SUPPORT_PHONE = '+91 98765 43210';

const COLORS = {
  bg: '#0b0b0f',
  panel: '#0d0d12',
  border: '#282830',
  text: '#ffffff',
  muted: '#8f929d',
  orange: '#ff7100',
  orangeLight: '#ff9a42',
};

const FAQS = [
  {
    q: 'How do I start receiving job requests?',
    a: 'Open the menu and turn on the availability toggle. When it shows ON, you will receive new requests.',
  },
  {
    q: 'How do I accept a job?',
    a: 'Go to New Requests, open a request and tap Accept. Once accepted, it appears in your jobs.',
  },
  {
    q: 'When do I get paid?',
    a: 'Your completed jobs and payouts are listed in the Earnings section.',
  },
  {
    q: 'How do I change my phone number or address?',
    a: 'Go to My Profile, edit your contact details and tap Save changes.',
  },
  {
    q: 'Can I change my government ID after uploading?',
    a: 'No. The ID can be uploaded only once and cannot be changed or removed. Contact support if there is a mistake.',
  },
  {
    q: 'I forgot my password. What should I do?',
    a: 'Use Change Password from the menu if you are logged in. Otherwise, contact support and we will help you.',
  },
];

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);

  return (
    <Pressable
      onPress={() => setOpen((v) => !v)}
      style={[styles.faq, open && styles.faqOpen]}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
    >
      <View style={styles.faqHead}>
        <Text style={styles.faqQ}>{q}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={COLORS.muted} />
      </View>
      {open && <Text style={styles.faqA}>{a}</Text>}
    </Pressable>
  );
}

function ContactRow({
  icon,
  label,
  value,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.contact, pressed && { opacity: 0.8 }]}
    >
      <View style={styles.contactIcon}>
        <Ionicons name={icon} size={20} color={COLORS.orange} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.contactLabel}>{label}</Text>
        <Text style={styles.contactValue}>{value}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color="#4a4d58" />
    </Pressable>
  );
}

export default function SupportScreen() {
  const sendEmail = () => Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {});
  const callSupport = () => Linking.openURL(`tel:${SUPPORT_PHONE.replace(/\s/g, '')}`).catch(() => {});

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.heading}>Contact us</Text>
      <View style={styles.group}>
        <ContactRow icon="mail-outline" label="Support email" value={SUPPORT_EMAIL} onPress={sendEmail} />
        <ContactRow icon="call-outline" label="Contact number" value={SUPPORT_PHONE} onPress={callSupport} />
      </View>

      <Text style={styles.heading}>Frequently asked questions</Text>
      <View style={styles.group}>
        {FAQS.map((f) => (
          <FaqItem key={f.q} q={f.q} a={f.a} />
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, paddingBottom: 40 },

  heading: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 12,
    marginLeft: 2,
  },
  group: { gap: 10, marginBottom: 20 },

  contact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.panel,
  },
  contactIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,113,0,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,113,0,0.28)',
  },
  contactLabel: { color: COLORS.muted, fontSize: 12 },
  contactValue: { color: COLORS.text, fontSize: 14, fontWeight: '600', marginTop: 2 },

  faq: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.panel,
  },
  faqOpen: { borderColor: 'rgba(255,113,0,0.35)' },
  faqHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  faqQ: { flex: 1, color: COLORS.text, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  faqA: { color: COLORS.muted, fontSize: 13, lineHeight: 20, marginTop: 10 },
});