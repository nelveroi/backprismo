export interface AudioApi {
  start: () => void;
  setMuted: (m: boolean) => void;
  isMuted: () => boolean;
  setIntensity: (glow: number, dispersion: number, mass: number) => void;
  blip: (kind: 'click' | 'rec' | 'power') => void;
  swell: (amount: number) => void;
}

export function buildAudio(): AudioApi {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let droneGain: GainNode | null = null;
  let shimmerGain: GainNode | null = null;
  let filter: BiquadFilterNode | null = null;
  let muted = false;
  let started = false;
  let targetIntensity = 0.5;

  const ensure = (): void => {
    if (ctx) return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.72;
    master.connect(ctx.destination);

    droneGain = ctx.createGain();
    droneGain.gain.value = 0.0;
    filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    filter.Q.value = 0.65;
    droneGain.connect(filter);
    filter.connect(master);

    const freqs = [55, 55.18, 82.41, 110.12];
    freqs.forEach((f, i) => {
      const osc = ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = ctx!.createGain();
      g.gain.value = i < 2 ? 0.42 - i * 0.04 : 0.11 - (i - 2) * 0.025;
      const drift = ctx!.createOscillator();
      drift.frequency.value = 0.012 + i * 0.003;
      const driftGain = ctx!.createGain();
      driftGain.gain.value = 3 + i * 1.5;
      drift.connect(driftGain);
      driftGain.connect(osc.detune);
      osc.connect(g);
      g.connect(droneGain!);
      osc.start();
      drift.start();
    });

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.018;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 55;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    const tide = ctx.createOscillator();
    tide.frequency.value = 0.021;
    const tideGain = ctx.createGain();
    tideGain.gain.value = 0.016;
    tide.connect(tideGain);
    tideGain.connect(droneGain.gain);
    tide.start();

    shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0;
    shimmerGain.connect(master);
    const shimmerFreqs = [523.25, 659.25, 783.99, 987.77, 1318.5];
    shimmerFreqs.forEach((f, i) => {
      const osc = ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = ctx!.createGain();
      g.gain.value = 0.04 / (i + 1);
      const trem = ctx!.createOscillator();
      trem.frequency.value = 0.022 + i * 0.008;
      const tremGain = ctx!.createGain();
      tremGain.gain.value = 0.018 / (i + 1);
      trem.connect(tremGain);
      tremGain.connect(g.gain);
      osc.connect(g);
      g.connect(shimmerGain!);
      osc.start();
      trem.start();
    });
  };

  const apply = (): void => {
    if (!ctx || !master || !droneGain || !shimmerGain || !filter) return;
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(muted ? 0 : 0.72, t, 0.55);
    droneGain.gain.setTargetAtTime(0.085 + targetIntensity * 0.095, t, 1.8);
    shimmerGain.gain.setTargetAtTime(0.035 + targetIntensity * 0.06, t, 2.6);
    filter.frequency.setTargetAtTime(150 + targetIntensity * 260, t, 2.4);
  };

  const start = (): void => {
    ensure();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
    if (!started) {
      started = true;
      apply();
    }
  };

  const setMuted = (m: boolean): void => {
    muted = m;
    if (started) apply();
  };

  const setIntensity = (glow: number, dispersion: number, mass: number): void => {
    targetIntensity = Math.min(1, glow * 0.4 + dispersion * 0.35 + mass * 0.15);
    if (started) apply();
  };

  const blip = (kind: 'click' | 'rec' | 'power'): void => {
    if (!ctx || !master || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = kind === 'rec' ? 'square' : 'triangle';
    const base = kind === 'power' ? 180 : kind === 'rec' ? 660 : 420;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * (kind === 'power' ? 0.5 : 1.6), t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(kind === 'rec' ? 0.12 : 0.08, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.16);
  };

  const swell = (amount: number): void => {
    if (!ctx || !droneGain || muted) return;
    const t = ctx.currentTime;
    droneGain.gain.cancelScheduledValues(t);
    droneGain.gain.setTargetAtTime(0.085 + targetIntensity * 0.095 + amount * 0.14, t, 0.9);
    droneGain.gain.setTargetAtTime(0.085 + targetIntensity * 0.095, t + 1.4, 2.4);
  };

  return { start, setMuted, isMuted: () => muted, setIntensity, blip, swell };
}