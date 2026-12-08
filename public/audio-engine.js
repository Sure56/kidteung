// ================= ACOUSTIC MESSENGER & LINE AUDIO ENGINE (v5.5) =================
// Uses soft low-pass filtering + dual-tap acoustic reverb tail so every chime,
// pop, and Messenger-style ringtone sounds warm, natural, and non-robotic.

let ktAudioCtx = null;
let ktReverbBus = null;

function getWarmAudioCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ktAudioCtx) {
    ktAudioCtx = new AC();
    // Create a gentle warm room-reverb bus (dry + soft filtered echo tail)
    const masterGain = ktAudioCtx.createGain();
    masterGain.gain.value = 0.9;
    masterGain.connect(ktAudioCtx.destination);

    const delay1 = ktAudioCtx.createDelay();
    delay1.delayTime.value = 0.065;
    const delay2 = ktAudioCtx.createDelay();
    delay2.delayTime.value = 0.13;

    const fbFilter = ktAudioCtx.createBiquadFilter();
    fbFilter.type = 'lowpass';
    fbFilter.frequency.value = 2600;

    const wetGain = ktAudioCtx.createGain();
    wetGain.gain.value = 0.22;

    const inputBus = ktAudioCtx.createGain();
    inputBus.connect(masterGain); // Dry path
    inputBus.connect(delay1);
    delay1.connect(fbFilter);
    fbFilter.connect(wetGain);
    wetGain.connect(masterGain);
    fbFilter.connect(delay2);
    delay2.connect(wetGain);

    ktReverbBus = inputBus;
  }
  if (ktAudioCtx.state === 'suspended') ktAudioCtx.resume().catch(() => {});
  return ktAudioCtx;
}

function playMarimbaNote(ctx, freq, startTime, duration, volume = 0.14) {
  const dest = ktReverbBus || ctx.destination;

  // Fundamental warm wood tone
  const osc1 = ctx.createOscillator();
  osc1.type = 'sine';
  osc1.frequency.setValueAtTime(freq, startTime);

  // Soft 2nd harmonic (marimba/kalimba woody body)
  const osc2 = ctx.createOscillator();
  osc2.type = 'triangle';
  osc2.frequency.setValueAtTime(freq * 2, startTime);

  const lpf = ctx.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.setValueAtTime(Math.min(4800, freq * 3.8), startTime);
  lpf.frequency.exponentialRampToValueAtTime(Math.max(800, freq * 1.4), startTime + duration);

  const gain1 = ctx.createGain();
  gain1.gain.setValueAtTime(0.0001, startTime);
  gain1.gain.linearRampToValueAtTime(volume, startTime + 0.006);
  gain1.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  const gain2 = ctx.createGain();
  gain2.gain.setValueAtTime(0.0001, startTime);
  gain2.gain.linearRampToValueAtTime(volume * 0.22, startTime + 0.004);
  gain2.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.45);

  osc1.connect(lpf);
  osc2.connect(gain2);
  gain2.connect(lpf);
  lpf.connect(gain1);
  gain1.connect(dest);

  osc1.start(startTime);
  osc2.start(startTime);
  osc1.stop(startTime + duration + 0.03);
  osc2.stop(startTime + duration + 0.03);
}

function playBubblePop(ctx, startTime, volume = 0.12) {
  const dest = ktReverbBus || ctx.destination;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(240, startTime);
  osc.frequency.exponentialRampToValueAtTime(640, startTime + 0.042);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(volume, startTime + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.055);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(startTime);
  osc.stop(startTime + 0.065);
}

window.KidTeungAudio = {
  getCtx: getWarmAudioCtx,

  playSend() {
    const ctx = getWarmAudioCtx();
    if (!ctx) return;
    playBubblePop(ctx, ctx.currentTime, 0.1);
  },

  // Authentic warm Messenger-like "Pop-Ding!"
  playMessengerReceive() {
    const ctx = getWarmAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    playBubblePop(ctx, now, 0.11);
    playMarimbaNote(ctx, 587.33, now + 0.02, 0.11, 0.11); // D5 soft warm pop
    playMarimbaNote(ctx, 1174.66, now + 0.068, 0.26, 0.15); // D6 bright acoustic bell
  },

  // Authentic crisp LINE-like woody marimba "ตึ๊ง-ดึง!"
  playLineReceive() {
    const ctx = getWarmAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    playMarimbaNote(ctx, 880.0, now, 0.12, 0.14); // A5
    playMarimbaNote(ctx, 1318.51, now + 0.082, 0.28, 0.16); // E6
  },

  // Breezy Messenger-inspired melodic incoming call ringtone riff
  playMessengerRingtone() {
    const ctx = getWarmAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Soft bouncy Messenger-like marimba motif: B4 -> D5 -> E5 -> F#5 -> D5 -> B4 -> E5
    const pattern = [
      { f: 493.88, t: 0.0, d: 0.18, v: 0.12 },
      { f: 587.33, t: 0.15, d: 0.18, v: 0.13 },
      { f: 659.25, t: 0.3, d: 0.2, v: 0.14 },
      { f: 739.99, t: 0.48, d: 0.26, v: 0.15 },
      { f: 587.33, t: 0.72, d: 0.2, v: 0.12 },
      { f: 659.25, t: 0.9, d: 0.34, v: 0.14 },
    ];
    for (const n of pattern) {
      playMarimbaNote(ctx, n.f, now + n.t, n.d, n.v);
    }
  },

  playCallConnect() {
    const ctx = getWarmAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    playMarimbaNote(ctx, 523.25, now, 0.14, 0.1);
    playMarimbaNote(ctx, 783.99, now + 0.09, 0.22, 0.12);
  },

  playCallEnd() {
    const ctx = getWarmAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    playMarimbaNote(ctx, 523.25, now, 0.12, 0.1);
    playMarimbaNote(ctx, 392.0, now + 0.1, 0.22, 0.1);
  },
};
