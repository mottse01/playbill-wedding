// WebAudio engine: metronome, count-in, and a light piano-ish voice used for
// the reference playback ("hear it once, then read it").

let ctx = null;

export function audioContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * A struck-string approximation: a few detuned partials with fast decay plus a
 * click of filtered noise for the hammer. Cheap enough to schedule hundreds of.
 */
export function playPianoNote(when, midi, duration, gain = 0.28) {
  const ac = audioContext();
  if (!ac) return;
  const f = midiToFreq(midi);
  const out = ac.createGain();
  out.connect(ac.destination);
  out.gain.setValueAtTime(0.0001, when);
  out.gain.exponentialRampToValueAtTime(gain, when + 0.008);
  const release = Math.min(2.2, Math.max(0.35, duration * 0.9));
  out.gain.exponentialRampToValueAtTime(0.0001, when + release);

  const partials = [
    [1, 1], [2, 0.32], [3, 0.14], [4, 0.07], [5.02, 0.03],
  ];
  for (const [mult, amp] of partials) {
    const osc = ac.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f * mult, when);
    const g = ac.createGain();
    // Higher partials die away faster, as they do on a real string.
    g.gain.setValueAtTime(amp, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + release / (1 + mult * 0.35));
    osc.connect(g).connect(out);
    osc.start(when);
    osc.stop(when + release + 0.05);
  }
  return out;
}

export function playClick(when, accent = false) {
  const ac = audioContext();
  if (!ac) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(accent ? 1600 : 1050, when);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(accent ? 0.2 : 0.11, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
  osc.connect(g).connect(ac.destination);
  osc.start(when);
  osc.stop(when + 0.08);
}

/**
 * Schedules metronome clicks and (optionally) the score itself.
 * Returns a handle with stop().
 */
export function startPlayback({ score, startTime, metronome, playScore, onEnd }) {
  const ac = audioContext();
  if (!ac) return { stop() {} };
  const secPerTick = 60 / score.tempo / 48;
  const stops = [];

  if (metronome) {
    const beatTicks = score.ts.beat;
    const total = score.totalTicks;
    for (let t = 0; t <= total; t += beatTicks) {
      const at = startTime + t * secPerTick;
      playClick(at, t % score.ts.ticks === 0);
    }
  }

  if (playScore) {
    for (const hand of ['rh', 'lh']) {
      for (const note of score.staves[hand] || []) {
        if (note.rest) continue;
        for (const p of note.pitches) {
          const g = playPianoNote(
            startTime + note.onset * secPerTick,
            p.midi,
            note.duration * secPerTick,
            hand === 'lh' ? 0.2 : 0.28,
          );
          if (g) stops.push(g);
        }
      }
    }
  }

  const endsAt = startTime + score.totalTicks * secPerTick;
  const timer = setTimeout(() => onEnd && onEnd(), Math.max(0, (endsAt - ac.currentTime) * 1000) + 120);

  return {
    stop() {
      clearTimeout(timer);
      const now = ac.currentTime;
      for (const g of stops) {
        try {
          g.gain.cancelScheduledValues(now);
          g.gain.setValueAtTime(g.gain.value, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
        } catch { /* node already finished */ }
      }
    },
  };
}

/** Count-in clicks before the exercise starts. Returns the exercise start time. */
export function scheduleCountIn(score, beats) {
  const ac = audioContext();
  if (!ac) return 0;
  const secPerBeat = (score.ts.beat / 48) * (60 / score.tempo);
  const start = ac.currentTime + 0.18;
  for (let i = 0; i < beats; i++) playClick(start + i * secPerBeat, i === 0);
  return start + beats * secPerBeat;
}

export const now = () => (audioContext() ? audioContext().currentTime : performance.now() / 1000);
