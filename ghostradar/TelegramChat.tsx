import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  KeyboardAvoidingView,
  LayoutAnimation,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TextInputContentSizeChangeEventData,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Message } from './types';
import { schedulePeerReply, triggerMessageHaptic } from './AutoResponder';

const COLORS = {
  black: '#000000',
  incoming: '#0A1C12',
  green: '#00FF66',
  muted: '#00CC52',
  divider: 'rgba(15, 246, 97, 0.1)',
  soft: '#88A892',
};

const initialMessages: Message[] = [
  { id: '1', text: 'Hey! Signal established over local BLE mesh 📡', sender: 'incoming', timestamp: '10:42 AM' },
  { id: '2', text: 'No internet required. We\'re on encrypted local frequency.', sender: 'incoming', timestamp: '10:42 AM' },
  { id: '3', text: 'That\'s awesome. Does this auto-route through nearby nodes?', sender: 'outgoing', timestamp: '10:43 AM', status: 'read' },
  { id: '4', text: 'Yeah, zero servers! Try sending a message.', sender: 'incoming', timestamp: '10:43 AM' },
];

function MessageBubble({ item }: { item: Message }) {
  const scale = useRef(new Animated.Value(0.92)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 8, tension: 80, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
  }, [opacity, scale]);

  const outgoing = item.sender === 'outgoing';
  return (
    <Animated.View style={[styles.bubbleRow, outgoing && styles.outgoingRow, { transform: [{ scale }], opacity }]}>
      <View style={[styles.bubble, outgoing ? styles.outgoingBubble : styles.incomingBubble]}>
        <Text style={[styles.messageText, outgoing && styles.outgoingText]}>{item.text}</Text>
        <View style={styles.metaRow}>
          <Text style={[styles.time, outgoing && styles.outgoingTime]}>{item.timestamp}</Text>
          {outgoing && <Text style={styles.checks}>{item.status === 'read' ? '✓✓' : '✓'}</Text>}
        </View>
      </View>
    </Animated.View>
  );
}

function TypingIndicator() {
  const pulse = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.35, duration: 650, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.Text style={[styles.typing, { opacity: pulse }]}>ghost_node_01 is typing...</Animated.Text>;
}

export default function TelegramChat() {
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState('');
  const [composerHeight, setComposerHeight] = useState(42);
  const [isTyping, setIsTyping] = useState(false);
  const replyCleanup = useRef<(() => void) | null>(null);

  useEffect(() => () => replyCleanup.current?.(), []);

  const sendMessage = async () => {
    const text = draft.trim();
    if (!text) return;
    const now = new Date();
    const timestamp = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const next: Message = { id: `user-${Date.now()}`, text, sender: 'outgoing', timestamp, status: 'read' };
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setMessages((current) => [...current, next]);
    setDraft('');
    setComposerHeight(42);
    await triggerMessageHaptic();
    replyCleanup.current?.();
    replyCleanup.current = schedulePeerReply(text, setIsTyping, (reply) => {
      const replyTime = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setMessages((current) => [...current, { id: `peer-${Date.now()}`, text: reply, sender: 'incoming', timestamp: replyTime }]);
    });
  };

  const onComposerSize = (event: NativeSyntheticEvent<TextInputContentSizeChangeEventData>) => {
    setComposerHeight(Math.min(116, Math.max(42, event.nativeEvent.contentSize.height)));
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" backgroundColor={COLORS.black} />
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <Pressable style={styles.backButton}><Text style={styles.backIcon}>‹</Text></Pressable>
          <View style={styles.avatar}><Text style={styles.avatarText}>G</Text><View style={styles.onlineDot} /></View>
          <View style={styles.identity}>
            <Text style={styles.handle}>@ghost_node_01</Text>
            {isTyping ? <TypingIndicator /> : <Text style={styles.status}>Online <Text style={styles.bullet}>•</Text> BLE Signal 98%</Text>}
          </View>
          <View style={styles.headerActions}><Text style={styles.lock}>⌕</Text><Text style={styles.menu}>⋮</Text></View>
        </View>

        <View style={styles.encryption}><Text style={styles.lockSmall}>▣</Text><Text style={styles.encryptionText}>Encrypted P2P session · no servers</Text></View>
        <FlatList
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <MessageBubble item={item} />}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={(width, height) => undefined}
        />

        <View style={styles.composerShell}>
          <Pressable style={styles.attach}><Text style={styles.attachText}>＋</Text></Pressable>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onContentSizeChange={onComposerSize}
            multiline
            placeholder="Message"
            placeholderTextColor="#587362"
            style={[styles.input, { height: composerHeight }]}
            selectionColor={COLORS.green}
          />
          <Pressable style={styles.emoji}><Text style={styles.emojiText}>☺</Text></Pressable>
          <Pressable onPress={sendMessage} style={({ pressed }) => [styles.send, pressed && styles.sendPressed]}><Text style={styles.sendText}>↑</Text></Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.black },
  container: { flex: 1, backgroundColor: COLORS.black },
  header: { height: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: COLORS.divider },
  backButton: { width: 26, justifyContent: 'center' },
  backIcon: { color: COLORS.green, fontSize: 40, lineHeight: 38, fontWeight: '200' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#123B24', alignItems: 'center', justifyContent: 'center', marginHorizontal: 9 },
  avatarText: { color: COLORS.green, fontSize: 21, fontWeight: '800' },
  onlineDot: { position: 'absolute', right: -1, bottom: 0, width: 12, height: 12, borderRadius: 6, backgroundColor: COLORS.green, borderWidth: 2, borderColor: COLORS.black },
  identity: { flex: 1 },
  handle: { color: '#F1FFF4', fontSize: 16, fontWeight: '700', letterSpacing: 0.1 },
  status: { color: COLORS.muted, fontSize: 12, marginTop: 4 },
  bullet: { color: COLORS.green },
  typing: { color: COLORS.green, fontSize: 12, marginTop: 4 },
  headerActions: { flexDirection: 'row', gap: 17, alignItems: 'center' },
  lock: { color: COLORS.muted, fontSize: 22, transform: [{ rotate: '180deg' }] },
  menu: { color: COLORS.soft, fontSize: 26, marginTop: -5 },
  encryption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.divider },
  lockSmall: { color: COLORS.muted, fontSize: 13, marginRight: 6 },
  encryptionText: { color: '#587362', fontSize: 11, letterSpacing: 0.2 },
  listContent: { paddingHorizontal: 13, paddingVertical: 20, gap: 10 },
  bubbleRow: { width: '100%', alignItems: 'flex-start' },
  outgoingRow: { alignItems: 'flex-end' },
  bubble: { maxWidth: '82%', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 7, borderRadius: 17, borderBottomLeftRadius: 4 },
  incomingBubble: { backgroundColor: COLORS.incoming, borderWidth: 1, borderColor: 'rgba(0, 255, 102, 0.08)' },
  outgoingBubble: { backgroundColor: COLORS.green, borderBottomLeftRadius: 17, borderBottomRightRadius: 4 },
  messageText: { color: '#DBF5E3', fontSize: 15, lineHeight: 21 },
  outgoingText: { color: COLORS.black },
  metaRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: 3, gap: 5 },
  time: { color: '#638B70', fontSize: 10 },
  outgoingTime: { color: '#087B39' },
  checks: { color: '#087B39', fontSize: 13, fontWeight: '800', letterSpacing: -3 },
  composerShell: { minHeight: 66, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'flex-end', borderTopWidth: 1, borderTopColor: COLORS.divider, backgroundColor: '#030705' },
  attach: { width: 33, height: 42, alignItems: 'center', justifyContent: 'center' },
  attachText: { color: COLORS.muted, fontSize: 26, fontWeight: '300' },
  input: { flex: 1, minHeight: 42, maxHeight: 116, backgroundColor: '#0C1710', color: '#F0FFF3', borderRadius: 21, paddingHorizontal: 15, paddingTop: 11, paddingBottom: 9, fontSize: 15, borderWidth: 1, borderColor: 'rgba(0,255,102,0.12)' },
  emoji: { width: 33, height: 42, alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
  emojiText: { color: COLORS.muted, fontSize: 23 },
  send: { width: 42, height: 42, borderRadius: 21, backgroundColor: COLORS.green, alignItems: 'center', justifyContent: 'center', marginLeft: 2, shadowColor: COLORS.green, shadowOpacity: 0.8, shadowRadius: 9, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  sendPressed: { transform: [{ scale: 0.9 }], opacity: 0.8 },
  sendText: { color: COLORS.black, fontSize: 26, fontWeight: '800', marginTop: -3 },
});
