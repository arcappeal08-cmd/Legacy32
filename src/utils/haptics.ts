export type HapticPattern =
  | 'tap'
  | 'tick'
  | 'detent'
  | 'heavy'
  | 'estop'
  | 'connect'
  | 'error';

const VIBRATION_PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 12,
  tick: 6,
  detent: 18,
  heavy: [24, 18, 24],
  estop: [45, 25, 45, 25, 70],
  connect: [14, 24, 30],
  error: [30, 40, 30],
};

let audioCtx: AudioContext | null = null;

function playMechanicalClick(kind: HapticPattern) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    const isHeavy = kind === 'estop' || kind === 'heavy' || kind === 'connect';
    osc.type = isHeavy ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(kind === 'estop' ? 140 : kind === 'detent' ? 520 : 920, now);
    osc.frequency.exponentialRampToValueAtTime(kind === 'estop' ? 55 : 180, now + 0.018);

    gain.gain.setValueAtTime(isHeavy ? 0.09 : 0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (isHeavy ? 0.04 : 0.018));

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + (isHeavy ? 0.045 : 0.02));
  } catch {
    // Ignore audio context errors when autoplay blocked
  }
}

export function triggerHaptic(
  kind: HapticPattern,
  hapticsEnabled = true,
  audioClickEnabled = false,
): void {
  if (hapticsEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(VIBRATION_PATTERNS[kind]);
    } catch {
      // Ignore unsupported vibration environments
    }
  }
  if (audioClickEnabled) {
    playMechanicalClick(kind);
  }
}
