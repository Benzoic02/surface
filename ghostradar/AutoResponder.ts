import * as Haptics from 'expo-haptics';

const fallbackReplies = [
  'Packet received and decrypted. [Simulated Latency: 12ms] 🟢',
  'Loud and clear! The local node routing is working flawlessly.',
  'Got it! Sending an encrypted confirmation back through the mesh 🚀',
];

export function simulatePeerReply(userMessage: string): string {
  const message = userMessage.toLowerCase();
  if (/how are you|how are u|how's it going/.test(message)) {
    return 'Hyped! ⚡ The mesh network is running at peak 60 FPS and zero latency! How are you doing today?';
  }
  if (/hello|hi|hey/.test(message)) {
    return 'Hey there! Signal received loud and clear over local Bluetooth. What are you building today?';
  }
  if (/code|friday|demo/.test(message)) {
    return 'Friday Code generated this entire chat thread natively! Pretty slick Telegram clone, right? 🔥';
  }
  return fallbackReplies[Math.floor(Math.random() * fallbackReplies.length)];
}

export async function triggerMessageHaptic() {
  await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

export function schedulePeerReply(
  userMessage: string,
  onTyping: (typing: boolean) => void,
  onReply: (text: string) => void,
): () => void {
  onTyping(true);
  const timeout = setTimeout(async () => {
    onTyping(false);
    await triggerMessageHaptic();
    onReply(simulatePeerReply(userMessage));
  }, 1500 + Math.round(Math.random() * 1000));

  return () => clearTimeout(timeout);
}
