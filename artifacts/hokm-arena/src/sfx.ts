/**
 * Phase 29: short synthesized SFX cues — no audio assets, no autoplay.
 * The AudioContext is only ever created from a user gesture (the first
 * click that reaches play()), and every cue is gated by the stored mute
 * preference. Audio failures are swallowed — sound must never break a game.
 */
const KEY = 'hokm.sfx.enabled';

function stored(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

let ctx: AudioContext | null = null;

function tone(at: number, freq: number, dur: number, type: OscillatorType, gain: number) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

export const sfx = {
  enabled(): boolean {
    return stored();
  },
  toggle(): boolean {
    const next = !stored();
    try {
      localStorage.setItem(KEY, next ? 'on' : 'off');
    } catch { /* storage unavailable — keep session-only */ }
    return next;
  },
  play(name: 'card' | 'collect' | 'coin' | 'deal'): void {
    if (!stored()) return;
    try {
      if (!ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        ctx = new Ctor();
      }
      if (ctx.state === 'suspended') void ctx.resume();
      const t = ctx.currentTime;
      if (name === 'card') {
        tone(t, 620, 0.08, 'triangle', 0.05);
        tone(t + 0.05, 880, 0.07, 'triangle', 0.035);
      } else if (name === 'collect') {
        tone(t, 520, 0.1, 'sine', 0.06);
        tone(t + 0.09, 784, 0.13, 'sine', 0.05);
      } else if (name === 'coin') {
        tone(t, 988, 0.07, 'square', 0.035);
        tone(t + 0.07, 1319, 0.13, 'square', 0.03);
      } else if (name === 'deal') {
        for (let i = 0; i < 4; i++) tone(t + i * 0.055, 440 + i * 70, 0.045, 'triangle', 0.028);
      }
    } catch { /* audio unavailable — silent */ }
  },
};
