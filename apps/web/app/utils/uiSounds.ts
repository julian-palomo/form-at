// The interface sounds, synthesised with Web Audio: nothing to license, and
// nothing shared with the player. They play on an AudioContext of their own,
// through their own gain, to the context's destination. Never connect them to
// a media element or the player's output (an invariant test reads this file).
//
// - tick: changing section. A closed hi-hat: noise through a 7kHz
//   high-pass, ~35ms.
// - key: any other control the site answers. A mechanical key: a filtered
//   noise click and a low thock, ~25ms.
// The tick's and the key's pitch wander by ±3% on each play; the chime's
// doesn't.
// - chime: a set saved for offline. Three rising square beeps, 55ms apart.
export type UiSound = "tick" | "key" | "chime";

/** How loud every sound is, before the device's own volume. Quiet on purpose. */
const SOUND_GAIN = 0.12;
const NOISE_SECONDS = 0.05;
const CHIME_HZ = [660, 880, 1320];
const CHIME_STEP_S = 0.055;
const CHIME_BEEP_S = 0.035;
/** How far the tick's and the key's pitch wander, each way, on every play:
 *  a sound heard often stays alive when no two plays are quite the same
 *  (Material's and Apple's guidance, linked in the interface sounds ADR). */
const PITCH_VARIATION = 0.03;

let context: AudioContext | null = null;
let output: GainNode | null = null;
let noise: AudioBuffer | null = null;

/**
 * Makes the context ready: creates it on first use and resumes it when the
 * browser has suspended it. Call it inside the click or keydown that asks
 * for a sound: browsers start or resume audio only within a user gesture.
 */
export function prepareSounds(): void {
  if (!context) {
    context = new AudioContext();
    output = context.createGain();
    output.gain.value = SOUND_GAIN;
    output.connect(context.destination);
    noise = context.createBuffer(
      1,
      Math.ceil(context.sampleRate * NOISE_SECONDS),
      context.sampleRate,
    );
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (context.state === "suspended") void context.resume();
}

/** Whether a press has prepared the context yet. A chime never creates one. */
export function hasSoundContext(): boolean {
  return context !== null;
}

/** Plays a sound now. Does nothing until a press has prepared the context. */
export function playSound(sound: UiSound): void {
  if (!context || !output || !noise) return;
  const at = context.currentTime;
  switch (sound) {
    case "tick":
      tick(context, output, noise, at);
      return;
    case "key":
      key(context, output, noise, at);
      return;
    case "chime":
      chime(context, output, at);
      return;
    default: {
      const unhandled: never = sound;
      throw new Error(String(unhandled));
    }
  }
}

// A short burst: `peak` at once, decaying to silence over `length` seconds.
function envelope(ctx: AudioContext, peak: number, at: number, length: number): GainNode {
  const env = ctx.createGain();
  env.gain.setValueAtTime(peak, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  return env;
}

function noiseBurst(
  ctx: AudioContext,
  out: AudioNode,
  buffer: AudioBuffer,
  filterType: BiquadFilterType,
  hz: number,
  at: number,
  length: number,
) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = hz;
  src
    .connect(filter)
    .connect(envelope(ctx, 1, at, length))
    .connect(out);
  src.start(at);
  src.stop(at + length);
}

// A pitch factor within ±PITCH_VARIATION, new for every play.
const wander = () => 1 + (Math.random() * 2 - 1) * PITCH_VARIATION;

function tick(ctx: AudioContext, out: AudioNode, buffer: AudioBuffer, at: number) {
  noiseBurst(ctx, out, buffer, "highpass", 7000 * wander(), at, 0.035);
}

function key(ctx: AudioContext, out: AudioNode, buffer: AudioBuffer, at: number) {
  const pitch = wander();
  noiseBurst(ctx, out, buffer, "bandpass", 2500 * pitch, at, 0.012);
  const thock = ctx.createOscillator();
  thock.type = "sine";
  thock.frequency.value = 140 * pitch;
  thock.connect(envelope(ctx, 0.8, at, 0.025)).connect(out);
  thock.start(at);
  thock.stop(at + 0.025);
}

function chime(ctx: AudioContext, out: AudioNode, at: number) {
  CHIME_HZ.forEach((hz, i) => {
    const start = at + i * CHIME_STEP_S;
    const beep = ctx.createOscillator();
    beep.type = "square";
    beep.frequency.value = hz;
    // Square waves are loud for their level: a quarter of the others.
    beep.connect(envelope(ctx, 0.25, start, CHIME_BEEP_S)).connect(out);
    beep.start(start);
    beep.stop(start + CHIME_BEEP_S);
  });
}
