// Engraver: turns a generated score into positioned drawing primitives.
//
// Output is a flat, typed element list per system so the React layer stays a
// dumb renderer. All geometry is expressed in staff spaces (S) and scaled once
// at the end, which keeps the notation crisp at any zoom.

import { CLEF_MIDDLE_DIA, LETTERS, keyAlterations } from './theory.js';

// Canonical key-signature staff positions (diatonic index) in treble clef,
// in the order the accidentals appear. Bass clef sits two steps lower.
const SHARP_POS_TREBLE = [38, 35, 39, 36, 33, 37, 34]; // F C G D A E B
const FLAT_POS_TREBLE = [34, 37, 33, 36, 32, 35, 31];  // B E A D G C F
const BASS_KEYSIG_SHIFT = 14;

export const S = 1; // one staff space; the renderer multiplies by `scale`

const STAFF_H = 4;              // staff spans 4 spaces
const GRAND_GAP = 12;           // treble staff top -> bass staff top
// Padding leaves room for ledger lines, measure numbers and dynamics without
// leaving an ocean of white around a single-staff exercise.
const PAD = {
  grand: { top: 5.5, bottom: 6 },
  single: { top: 4.5, bottom: 5 },
};
const SYSTEM_GAP = 4;

const CLEF_W = 3.6;
const ACC_W = 1.15;
const TIME_W = 2.8;
const MEASURE_PAD_L = 1.2;
const MEASURE_PAD_R = 1.4;

/** Stable identity for a sounding pitch, shared with the grader. */
export const noteKey = (hand, onset, midi) => `${hand}:${onset}:${midi}`;

// ---------------------------------------------------------------------------
// Durations
// ---------------------------------------------------------------------------

const SIMPLE_UNITS = [192, 144, 96, 72, 48, 36, 24, 18, 12, 6];
const COMPOUND_UNITS = [288, 144, 72, 36, 24, 12, 6];

/**
 * Split a duration into note values that can actually be written, to be joined
 * by ties. 5/4's whole bar becomes a whole tied to a quarter, and so on.
 */
export function splitDuration(ticks, compound) {
  const units = compound ? COMPOUND_UNITS : SIMPLE_UNITS;
  const out = [];
  let left = ticks;
  let guard = 0;
  while (left > 0 && guard++ < 12) {
    const u = units.find((x) => x <= left);
    if (!u) break;
    out.push(u);
    left -= u;
  }
  return out.length ? out : [ticks];
}

const HEAD_BY_TICKS = {
  192: ['w', 0], 144: ['h', 1], 96: ['h', 0], 72: ['q', 1], 48: ['q', 0],
  36: ['8', 1], 24: ['8', 0], 18: ['16', 1], 12: ['16', 0], 6: ['32', 0],
  288: ['w', 1], 16: ['8', 0], 32: ['q', 0], 8: ['16', 0],
};

/** Notehead type, dot count, and beam count for a written duration. */
export function glyphForDuration(ticks) {
  const entry = HEAD_BY_TICKS[ticks] || ['q', 0];
  const [head, dots] = entry;
  const beams = head === '8' ? 1 : head === '16' ? 2 : head === '32' ? 3 : 0;
  const tuplet = ticks === 16 || ticks === 32 || ticks === 8;
  return { head, dots, beams, tuplet };
}

// ---------------------------------------------------------------------------
// Vertical placement
// ---------------------------------------------------------------------------

/** Y offset (in spaces, relative to the staff's top line) for a diatonic index. */
export function diaToY(clef, dia) {
  return 2 - (dia - CLEF_MIDDLE_DIA[clef]) / 2;
}

function ledgerLines(clef, dia) {
  const y = diaToY(clef, dia);
  const lines = [];
  // A note in the space just outside the staff needs no ledger; one sitting on
  // (or beyond) the next line position needs every line up to it.
  for (let ly = -1; ly >= Math.ceil(y - 0.001); ly--) lines.push(ly);
  for (let ly = 5; ly <= Math.floor(y + 0.001); ly++) lines.push(ly);
  return lines;
}

// ---------------------------------------------------------------------------
// Accidental state
// ---------------------------------------------------------------------------

const ACCIDENTAL_GLYPH = { '-2': 'bb', '-1': 'b', 0: 'n', 1: '#', 2: 'x' };

/** Per-measure accidental memory, seeded from the key signature. */
function makeAccidentalState(fifths) {
  const keyAlt = keyAlterations(fifths);
  let measure = new Map();
  return {
    reset() { measure = new Map(); },
    /** Returns the accidental glyph to print, or null. */
    needed(p) {
      const slot = `${p.letter}:${p.octave}`;
      const current = measure.has(slot) ? measure.get(slot) : keyAlt[p.letter];
      if (current === p.alter) return null;
      measure.set(slot, p.alter);
      return ACCIDENTAL_GLYPH[String(p.alter)] || 'n';
    },
  };
}

// ---------------------------------------------------------------------------
// Column building
// ---------------------------------------------------------------------------

/** Expand a generated note into one or more written notes joined by ties. */
function writtenNotes(note, compound) {
  const parts = splitDuration(note.duration, compound);
  let t = note.onset;
  return parts.map((d, i) => {
    const w = {
      onset: t,
      duration: d,
      rest: note.rest,
      pitches: note.pitches,
      source: note,
      tieFrom: i > 0,
      tieTo: i < parts.length - 1,
      ...glyphForDuration(d),
    };
    t += d;
    return w;
  });
}

/** Group a hand's notes into measures of written notes. */
function measuresFor(notes, ts, measureCount) {
  const out = Array.from({ length: measureCount }, () => []);
  for (const n of notes) {
    for (const w of writtenNotes(n, ts.compound)) {
      const m = Math.min(measureCount - 1, Math.floor(w.onset / ts.ticks));
      out[m].push(w);
    }
  }
  for (const m of out) m.sort((a, b) => a.onset - b.onset);
  return out;
}

/** Proportional spacing: shorter values get less room, but not linearly less. */
function columnWidth(minDuration) {
  return 2.3 + 5.2 * Math.pow(minDuration / 192, 0.6);
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

/**
 * @param {object} score  from generateExercise
 * @param {object} opts   { widthSpaces, scale, showFingerings }
 */
export function engrave(score, opts = {}) {
  const widthSpaces = opts.widthSpaces || 90;
  const scale = opts.scale || 9;
  const ts = score.ts;
  const hands = [];
  if (score.staves.rh && score.staves.rh.length) hands.push({ hand: 'rh', clef: 'treble', staff: 0 });
  if (score.staves.lh && score.staves.lh.length) hands.push({ hand: 'lh', clef: 'bass', staff: hands.length });
  if (!hands.length) return { systems: [], width: widthSpaces, height: 0, scale, tickMap: [] };

  const grand = hands.length > 1;
  const staffTop = (i) => (grand ? (i === 0 ? 0 : GRAND_GAP) : 0);
  const pad = grand ? PAD.grand : PAD.single;
  const staffBlock = (grand ? GRAND_GAP : 0) + STAFF_H;
  const systemHeight = staffBlock + pad.top + pad.bottom;

  const byHand = {};
  for (const h of hands) byHand[h.hand] = measuresFor(score.staves[h.hand], ts, score.measures);

  // ---- 1. Natural width of every measure --------------------------------
  const accState = {};
  for (const h of hands) accState[h.hand] = makeAccidentalState(score.key.fifths);

  const measurePlans = [];
  for (let m = 0; m < score.measures; m++) {
    for (const h of hands) accState[h.hand].reset();
    const onsets = new Set();
    for (const h of hands) for (const w of byHand[h.hand][m]) onsets.add(w.onset);
    const sorted = [...onsets].sort((a, b) => a - b);

    const columns = sorted.map((onset) => {
      let minDur = Infinity;
      let hasAccidental = false;
      const entries = [];
      for (const h of hands) {
        const w = byHand[h.hand][m].find((x) => x.onset === onset);
        if (!w) continue;
        minDur = Math.min(minDur, w.duration);
        const accs = w.rest ? [] : w.pitches.map((p) => (w.tieFrom ? null : accState[h.hand].needed(p)));
        if (accs.some(Boolean)) hasAccidental = true;
        entries.push({ h, w, accs });
      }
      return { onset, entries, width: columnWidth(minDur === Infinity ? 48 : minDur) + (hasAccidental ? ACC_W + 0.4 : 0) };
    });

    const contentWidth = columns.reduce((a, c) => a + c.width, 0);
    measurePlans.push({ index: m, columns, contentWidth, width: MEASURE_PAD_L + contentWidth + MEASURE_PAD_R });
  }

  // ---- 2. Break into systems --------------------------------------------
  const headerFirst = CLEF_W + Math.abs(score.key.fifths) * ACC_W + TIME_W + 2.2;
  const headerRest = CLEF_W + Math.abs(score.key.fifths) * ACC_W + 1.4;
  /** Greedy fill: as many measures per system as the width allows. */
  const breakInto = (limit) => {
    const rows = [];
    let cur = [];
    let curWidth = 0;
    let header = headerFirst;
    for (const mp of measurePlans) {
      if (cur.length && header + curWidth + mp.width > limit) {
        rows.push({ measures: cur, header });
        cur = [];
        curWidth = 0;
        header = headerRest;
      }
      cur.push(mp);
      curWidth += mp.width;
    }
    if (cur.length) rows.push({ measures: cur, header });
    return rows;
  };

  let systems = breakInto(widthSpaces - 2);

  // Even out the last line. A greedy fill happily leaves one bar stranded on a
  // system of its own; splitting the same measures evenly reads far better.
  if (systems.length > 1) {
    const per = Math.ceil(measurePlans.length / systems.length);
    const even = [];
    for (let i = 0; i < measurePlans.length; i += per) {
      even.push({
        measures: measurePlans.slice(i, i + per),
        header: even.length === 0 ? headerFirst : headerRest,
      });
    }
    const fits = even.every((row) =>
      row.header + row.measures.reduce((a, m) => a + m.width, 0) <= widthSpaces - 2);
    if (fits && even.length <= systems.length) systems = even;
  }

  // ---- 3. Emit elements --------------------------------------------------
  for (const h of hands) accState[h.hand] = makeAccidentalState(score.key.fifths);

  const out = [];
  const tickMap = [];
  const noteIndex = new Map();

  systems.forEach((sys, si) => {
    const header = sys.header;
    const naturalContent = sys.measures.reduce((a, m) => a + m.width, 0);
    const available = widthSpaces - header - 1;
    const stretch = naturalContent > 0 ? Math.max(1, available / naturalContent) : 1;
    const yOffset = si * (systemHeight + SYSTEM_GAP) + pad.top;

    const els = [];
    const staffWidth = widthSpaces - 1;

    for (const h of hands) {
      els.push({ t: 'staff', x: 0.5, y: yOffset + staffTop(h.staff), w: staffWidth });
    }
    if (grand) {
      els.push({ t: 'brace', x: 0.5, y1: yOffset, y2: yOffset + GRAND_GAP + STAFF_H });
      els.push({ t: 'barline', x: 0.5, y1: yOffset, y2: yOffset + GRAND_GAP + STAFF_H, style: 'single' });
    }

    // Clefs, key signature, time signature.
    let x = 1.4;
    for (const h of hands) {
      els.push({ t: 'clef', clef: h.clef, x, y: yOffset + staffTop(h.staff) });
    }
    x += CLEF_W;
    if (score.key.fifths !== 0) {
      const sharp = score.key.fifths > 0;
      const positions = sharp ? SHARP_POS_TREBLE : FLAT_POS_TREBLE;
      const count = Math.abs(score.key.fifths);
      for (const h of hands) {
        const shift = h.clef === 'bass' ? BASS_KEYSIG_SHIFT : 0;
        for (let i = 0; i < count; i++) {
          els.push({
            t: 'accidental', glyph: sharp ? '#' : 'b',
            x: x + i * ACC_W,
            y: yOffset + staffTop(h.staff) + diaToY(h.clef, positions[i] - shift),
          });
        }
      }
      x += count * ACC_W + 0.9;
    }
    if (si === 0) {
      for (const h of hands) {
        els.push({ t: 'timesig', x, y: yOffset + staffTop(h.staff), num: ts.num, den: ts.den });
      }
      x += TIME_W;
    }
    x += 0.6;

    // Measures.
    sys.measures.forEach((mp, mi) => {
      const measureStart = x;
      let cx = x + MEASURE_PAD_L * stretch;
      const beamCandidates = {};
      for (const h of hands) beamCandidates[h.hand] = [];

      for (const h of hands) accState[h.hand].reset();

      for (const col of mp.columns) {
        const colW = col.width * stretch;
        let accSlots = 0;
        // Re-run accidental logic in emit order so measure state stays correct.
        const rendered = [];
        for (const h of hands) {
          const w = byHand[h.hand][mp.index].find((z) => z.onset === col.onset);
          if (!w) continue;
          const accs = w.rest ? [] : w.pitches.map((p) => (w.tieFrom ? null : accState[h.hand].needed(p)));
          if (accs.some(Boolean)) accSlots = 1;
          rendered.push({ h, w, accs });
        }
        const noteX = cx + accSlots * (ACC_W + 0.6);

        for (const { h, w, accs } of rendered) {
          const top = yOffset + staffTop(h.staff);
          if (w.rest) {
            els.push({ t: 'rest', x: noteX, y: top + 2, head: w.head, dots: w.dots, duration: w.duration });
            continue;
          }
          const ys = w.pitches.map((p) => diaToY(h.clef, p.dia));
          const avg = ys.reduce((a, b) => a + b, 0) / ys.length;
          const stemUp = avg > 2;
          const ledger = new Set();
          w.pitches.forEach((p) => ledgerLines(h.clef, p.dia).forEach((l) => ledger.add(l)));

          const heads = w.pitches.map((p, i) => ({
            y: top + ys[i],
            accidental: accs[i],
            key: noteKey(h.hand, w.onset, p.midi),
            midi: p.midi,
            name: LETTERS[p.letter],
          }));

          const el = {
            t: 'note', x: noteX, top, head: w.head, dots: w.dots, beams: w.beams,
            tuplet: w.tuplet, stemUp, heads, hand: h.hand, clef: h.clef,
            onset: w.onset, duration: w.duration, system: si,
            ledger: [...ledger].map((l) => top + l),
            tieTo: w.tieTo, tieFrom: w.tieFrom,
            articulation: w.source.articulation,
            dynamic: w.tieFrom ? null : w.source.dynamic,
            fingering: opts.showFingerings ? w.source.fingering : null,
            yTop: top + Math.min(...ys),
            yBottom: top + Math.max(...ys),
          };
          els.push(el);
          for (const hd of heads) noteIndex.set(hd.key, { x: noteX, y: hd.y, system: si });
          beamCandidates[h.hand].push(el);
        }

        tickMap.push({ tick: col.onset, x: noteX, system: si, y: yOffset });
        cx += colW;
      }

      x += mp.width * stretch;
      const isLast = mp.index === score.measures - 1;
      els.push({
        t: 'barline', x, y1: yOffset, y2: yOffset + staffTop(hands[hands.length - 1].staff) + STAFF_H,
        style: isLast ? 'final' : 'single',
      });
      if (mi === 0 && si === 0) els.push({ t: 'measureNumber', x: measureStart, y: yOffset - 1.2, text: '1' });
      else if (mi === 0) els.push({ t: 'measureNumber', x: measureStart, y: yOffset - 1.2, text: String(mp.index + 1) });

      // Beams, per hand, per beam group.
      for (const h of hands) {
        emitBeams(els, beamCandidates[h.hand], ts, mp.index);
      }
    });

    out.push({
      index: si,
      y: yOffset,
      height: systemHeight,
      // Where the music starts, i.e. right of the clef and key signature.
      musicX: header + 0.6,
      // Vertical band to mask: the whole staff block plus its padding.
      bandY: yOffset - pad.top,
      bandHeight: systemHeight,
      elements: els,
    });
  });

  // Ties between split notes and slurs from the generator.
  addTies(out);
  if (score.slurs && score.slurs.length) addSlurs(out, score, noteIndex);

  const height = systems.length * systemHeight + (systems.length - 1) * SYSTEM_GAP;
  return {
    systems: out,
    width: widthSpaces,
    height,
    scale,
    tickMap: tickMap.sort((a, b) => a.tick - b.tick),
    noteIndex,
    grand,
  };
}

// ---------------------------------------------------------------------------
// Beaming
// ---------------------------------------------------------------------------

const STEM_LEN = 3.5;

/** Beam runs of short notes that share a beam group, then stem the rest. */
function emitBeams(els, notes, ts, measureIndex) {
  const measureStart = measureIndex * ts.ticks;
  const groups = [];
  let run = [];

  const flush = () => {
    if (run.length > 1) groups.push(run);
    else if (run.length === 1) stemAndFlag(els, run[0]);
    run = [];
  };

  for (const n of notes) {
    if (n.beams === 0) {
      // Quarters and longer break any beam and take a plain stem.
      flush();
      stemAndFlag(els, n);
      continue;
    }
    const g = Math.floor((n.onset - measureStart) / ts.beamGroup);
    const prev = run[run.length - 1];
    const contiguous = !prev || prev.onset + prev.duration === n.onset;
    const sameGroup = !prev || Math.floor((prev.onset - measureStart) / ts.beamGroup) === g;
    if (prev && (!contiguous || !sameGroup)) flush();
    run.push(n);
  }
  flush();

  for (const group of groups) {
    const up = group.filter((n) => n.stemUp).length >= group.length / 2;
    for (const n of group) n.stemUp = up;
    const first = group[0];
    const last = group[group.length - 1];
    const extreme = (n) => (up ? n.yTop : n.yBottom);
    let y1 = extreme(first) + (up ? -STEM_LEN : STEM_LEN);
    let y2 = extreme(last) + (up ? -STEM_LEN : STEM_LEN);
    // Gentle slope, capped so beams never look wild.
    const slope = Math.max(-1.4, Math.min(1.4, y2 - y1));
    y2 = y1 + slope;
    // Make sure no notehead pokes through the beam.
    for (const n of group) {
      const frac = (n.x - first.x) / Math.max(0.001, last.x - first.x);
      const beamY = y1 + slope * frac;
      const need = extreme(n) + (up ? -2.2 : 2.2);
      if (up && beamY > need) { const d = beamY - need; y1 -= d; y2 -= d; }
      if (!up && beamY < need) { const d = need - beamY; y1 += d; y2 += d; }
    }

    const stemX = (n) => n.x + (up ? 1.18 : 0);
    for (const n of group) {
      const frac = (n.x - first.x) / Math.max(0.001, last.x - first.x);
      const beamY = y1 + slope * frac;
      n.stemX = stemX(n);
      els.push({ t: 'stem', x: stemX(n), y1: up ? n.yBottom : n.yTop, y2: beamY });
    }

    for (let level = 0; level < 3; level++) {
      // Level 0 spans the whole group; deeper beams only span notes that need them.
      let seg = [];
      const emitSeg = () => {
        if (seg.length < 1) return;
        const a = seg[0];
        const b = seg[seg.length - 1];
        const fa = (a.x - first.x) / Math.max(0.001, last.x - first.x);
        const fb = (b.x - first.x) / Math.max(0.001, last.x - first.x);
        const off = (up ? 1 : -1) * level * 0.62;
        const x1 = stemX(a);
        const x2 = seg.length === 1
          ? stemX(a) + (a === first ? 1.0 : -1.0)
          : stemX(b);
        els.push({
          t: 'beam',
          x1, y1: y1 + slope * fa + off,
          x2, y2: seg.length === 1 ? y1 + slope * fa + off : y1 + slope * fb + off,
          up,
        });
        seg = [];
      };
      for (const n of group) {
        if (n.beams > level) seg.push(n);
        else emitSeg();
      }
      emitSeg();
      if (!group.some((n) => n.beams > level + 1)) break;
    }
  }
}

const MAX_STEM = 6.5;

/** A lone short note gets a stem and a flag; longer notes just a stem. */
function stemAndFlag(els, n) {
  if (n.head === 'w') return;
  const up = n.stemUp;
  const x = n.x + (up ? 1.18 : 0);
  n.stemX = x;
  const from = up ? n.yBottom : n.yTop;
  // Measure the stem from the notehead at its free end, but cap the total so a
  // wide chord does not trail a stem halfway down the page.
  const far = (up ? n.yTop : n.yBottom) + (up ? -STEM_LEN : STEM_LEN);
  const to = up ? Math.max(far, from - MAX_STEM) : Math.min(far, from + MAX_STEM);
  els.push({ t: 'stem', x, y1: from, y2: to });
  if (n.beams > 0) els.push({ t: 'flag', x, y: to, up, count: n.beams });
}

// ---------------------------------------------------------------------------
// Ties and slurs
// ---------------------------------------------------------------------------

function addTies(systems) {
  for (const sys of systems) {
    const notes = sys.elements.filter((e) => e.t === 'note' && e.tieTo);
    for (const n of notes) {
      const nextOnset = n.onset + n.duration;
      const partner = sys.elements.find(
        (e) => e.t === 'note' && e.hand === n.hand && e.onset === nextOnset && e.tieFrom);
      if (!partner) continue;
      const up = !n.stemUp;
      for (const hd of n.heads) {
        const match = partner.heads.find((h) => h.midi === hd.midi);
        if (!match) continue;
        sys.elements.push({
          t: 'tie', x1: n.x + 1.3, y1: hd.y, x2: partner.x - 0.1, y2: match.y, up,
        });
      }
    }
  }
}

function addSlurs(systems, score, noteIndex) {
  for (const slur of score.slurs) {
    const a = [...noteIndex.entries()].find(([k]) => k.startsWith(`${slur.hand}:${slur.from}:`));
    const b = [...noteIndex.entries()].find(([k]) => k.startsWith(`${slur.hand}:${slur.to}:`));
    if (!a || !b || a[1].system !== b[1].system) continue;
    const sys = systems[a[1].system];
    sys.elements.push({
      t: 'slur', x1: a[1].x + 0.6, y1: a[1].y - 2.4, x2: b[1].x + 0.6, y2: b[1].y - 2.4, up: true,
    });
  }
}

/**
 * Interpolate the playhead position for a tick, so it glides between the
 * columns rather than jumping from note to note.
 */
export function playheadAt(layout, tick) {
  const map = layout.tickMap;
  if (!map.length) return null;
  if (tick <= map[0].tick) return { ...map[0], height: layout.grand ? 16 : 4 + 3 };
  for (let i = 0; i < map.length - 1; i++) {
    const a = map[i];
    const b = map[i + 1];
    if (tick >= a.tick && tick <= b.tick) {
      const f = b.tick === a.tick ? 0 : (tick - a.tick) / (b.tick - a.tick);
      // Don't glide across a system break; hold at the end of the line instead.
      if (a.system !== b.system) return { x: a.x, y: a.y, system: a.system, height: layout.grand ? 16 : 7 };
      return { x: a.x + (b.x - a.x) * f, y: a.y, system: a.system, height: layout.grand ? 16 : 7 };
    }
  }
  const last = map[map.length - 1];
  return { ...last, height: layout.grand ? 16 : 7 };
}

/**
 * Geometry for the look-ahead curtain: the rectangles that hide everything
 * already passed. This is the index card a teacher slides over the bar you are
 * playing — if you have not read ahead, you cannot play it.
 *
 * The curtain's edge sits at `edgeTick`; everything before it is covered.
 * Returns `{ rects, edge }`, where `edge` is the visible boundary line.
 */
export function curtainAt(layout, edgeTick) {
  const pos = playheadAt(layout, edgeTick);
  if (!pos) return null;
  const rects = [];
  let edge = null;

  for (const sys of layout.systems) {
    // The brace and clef stay visible on every system, so the curtain reads as
    // a card laid over the music rather than a rendering fault.
    const from = sys.musicX;
    if (sys.index < pos.system) {
      // A system entirely behind the curtain: cover the rest of it.
      rects.push({ x: from, y: sys.bandY, w: layout.width - from, h: sys.bandHeight });
    } else if (sys.index === pos.system) {
      const to = Math.max(from, pos.x);
      if (to > from) rects.push({ x: from, y: sys.bandY, w: to - from, h: sys.bandHeight });
      edge = { x: to, y: sys.bandY, h: sys.bandHeight };
    }
  }
  return { rects, edge };
}
