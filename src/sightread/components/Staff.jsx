import { useMemo } from 'react';

// Music glyphs come from Noto Music (loaded from Google Fonts). SMuFL-style
// fonts put the glyph origin on the staff line the symbol is anchored to, so
// each glyph carries its own size and baseline offset, tuned here.
const MUSIC_FONT = "'Noto Music', 'Bravura', 'Segoe UI Symbol', serif";

const GLYPHS = {
  trebleClef: { char: '\u{1D11E}', size: 4, anchor: 3 },   // origin on the G line
  bassClef: { char: '\u{1D122}', size: 4, anchor: 1 },     // origin on the F line
  '#': { char: '♯', size: 3.2, dy: 0.98 },
  b: { char: '♭', size: 3.2, dy: 0.9 },
  n: { char: '♮', size: 3.2, dy: 0.98 },
  x: { char: '\u{1D12A}', size: 3.2, dy: 0.98 },
  bb: { char: '\u{1D12B}', size: 3.2, dy: 0.9 },
  restW: { char: '\u{1D13B}', size: 4, anchor: 1 },
  restH: { char: '\u{1D13C}', size: 4, anchor: 2 },
  restQ: { char: '\u{1D13D}', size: 4, anchor: 2 },
  rest8: { char: '\u{1D13E}', size: 4, anchor: 2 },
  rest16: { char: '\u{1D13F}', size: 4, anchor: 2 },
};

const REST_GLYPH = { w: 'restW', h: 'restH', q: 'restQ', 8: 'rest8', 16: 'rest16', 32: 'rest16' };

const HEAD_W = 0.62; // notehead half-width in staff spaces

function MusicText({ glyph, x, y, className }) {
  const g = GLYPHS[glyph];
  if (!g) return null;
  return (
    <text
      x={x}
      y={y + (g.dy || 0)}
      className={className}
      fontFamily={MUSIC_FONT}
      fontSize={g.size}
      style={{ pointerEvents: 'none' }}
    >
      {g.char}
    </text>
  );
}

function NoteHead({ head, cx, cy, state }) {
  const cls = `sr-head${state ? ` sr-head--${state}` : ''}`;
  if (head === 'w') {
    return (
      <g className={cls}>
        <ellipse cx={cx} cy={cy} rx={0.82} ry={0.45} />
        <ellipse cx={cx} cy={cy} rx={0.44} ry={0.19} className="sr-head-hole" transform={`rotate(-12 ${cx} ${cy})`} />
      </g>
    );
  }
  if (head === 'h') {
    return (
      <g className={cls}>
        <ellipse cx={cx} cy={cy} rx={HEAD_W} ry={0.45} transform={`rotate(-22 ${cx} ${cy})`} />
        <ellipse cx={cx} cy={cy} rx={0.33} ry={0.19} className="sr-head-hole" transform={`rotate(-22 ${cx} ${cy})`} />
      </g>
    );
  }
  return (
    <g className={cls}>
      <ellipse cx={cx} cy={cy} rx={HEAD_W} ry={0.45} transform={`rotate(-22 ${cx} ${cy})`} />
    </g>
  );
}

function Flag({ x, y, up, count }) {
  // A simple hooked flag, repeated for sixteenths and beyond.
  const dir = up ? 1 : -1;
  const items = [];
  for (let i = 0; i < count; i++) {
    const oy = y + dir * i * 0.85;
    items.push(
      <path
        key={i}
        className="sr-ink"
        d={`M ${x} ${oy} C ${x + 1.3} ${oy + dir * 0.9} ${x + 1.5} ${oy + dir * 1.6} ${x + 0.85} ${oy + dir * 2.6}
            C ${x + 1.5} ${oy + dir * 1.5} ${x + 0.9} ${oy + dir * 1.0} ${x} ${oy + dir * 1.0} Z`}
      />,
    );
  }
  return <g>{items}</g>;
}

function Brace({ x, y1, y2 }) {
  const mid = (y1 + y2) / 2;
  return (
    <path
      className="sr-brace"
      d={`M ${x} ${y1} C ${x - 1.5} ${y1 + 2.2} ${x + 0.9} ${mid - 1.4} ${x - 0.15} ${mid}
          C ${x + 0.9} ${mid + 1.4} ${x - 1.5} ${y2 - 2.2} ${x} ${y2}`}
    />
  );
}

function Element({ el, noteStates }) {
  switch (el.t) {
    case 'staff':
      return (
        <g className="sr-staff">
          {[0, 1, 2, 3, 4].map((i) => (
            <line key={i} x1={el.x} y1={el.y + i} x2={el.x + el.w} y2={el.y + i} />
          ))}
        </g>
      );
    case 'brace':
      return <Brace x={el.x} y1={el.y1} y2={el.y2} />;
    case 'clef':
      return <MusicText glyph={el.clef === 'treble' ? 'trebleClef' : 'bassClef'} x={el.x} y={el.y + GLYPHS[el.clef === 'treble' ? 'trebleClef' : 'bassClef'].anchor} className="sr-ink-text" />;
    case 'accidental':
      return <MusicText glyph={el.glyph} x={el.x} y={el.y} className="sr-ink-text" />;
    case 'timesig':
      return (
        <g className="sr-timesig">
          <text x={el.x} y={el.y + 1.75} textAnchor="middle" transform={`translate(${1.0} 0)`}>{el.num}</text>
          <text x={el.x} y={el.y + 3.85} textAnchor="middle" transform={`translate(${1.0} 0)`}>{el.den}</text>
        </g>
      );
    case 'barline':
      return el.style === 'final' ? (
        <g className="sr-ink">
          <rect x={el.x - 0.95} y={el.y1} width={0.16} height={el.y2 - el.y1} />
          <rect x={el.x - 0.55} y={el.y1} width={0.5} height={el.y2 - el.y1} />
        </g>
      ) : (
        <line className="sr-barline" x1={el.x} y1={el.y1} x2={el.x} y2={el.y2} />
      );
    case 'stem':
      return <line className="sr-stem" x1={el.x} y1={el.y1} x2={el.x} y2={el.y2} />;
    case 'beam': {
      const th = 0.5;
      return (
        <polygon
          className="sr-ink"
          points={`${el.x1},${el.y1} ${el.x2},${el.y2} ${el.x2},${el.y2 + th} ${el.x1},${el.y1 + th}`}
        />
      );
    }
    case 'flag':
      return <Flag x={el.x} y={el.y} up={el.up} count={el.count} />;
    case 'rest':
      return <MusicText glyph={REST_GLYPH[el.head] || 'restQ'} x={el.x} y={el.y - 2 + (GLYPHS[REST_GLYPH[el.head] || 'restQ'].anchor)} className="sr-ink-text" />;
    case 'tie':
    case 'slur': {
      const dir = el.up ? -1 : 1;
      const mx = (el.x1 + el.x2) / 2;
      const bulge = Math.min(1.6, 0.35 + Math.abs(el.x2 - el.x1) * 0.12);
      return (
        <path
          className="sr-slur"
          d={`M ${el.x1} ${el.y1 + dir * 0.55} Q ${mx} ${(el.y1 + el.y2) / 2 + dir * (0.55 + bulge)} ${el.x2} ${el.y2 + dir * 0.55}`}
        />
      );
    }
    case 'measureNumber':
      return <text className="sr-measure-number" x={el.x} y={el.y}>{el.text}</text>;
    case 'note': {
      const dotY = (y) => (Math.abs(y - el.top - Math.round(y - el.top)) < 0.01 ? y - 0.5 : y);
      return (
        <g>
          {el.ledger.map((ly, i) => (
            <line key={`l${i}`} className="sr-ledger" x1={el.x - 0.42} y1={ly} x2={el.x + 2 * HEAD_W + 0.42} y2={ly} />
          ))}
          {el.heads.map((h) => (
            <g key={h.key}>
              {h.accidental && (
                <MusicText glyph={h.accidental} x={el.x - 1.7} y={h.y} className="sr-ink-text" />
              )}
              <NoteHead head={el.head} cx={el.x + HEAD_W} cy={h.y} state={noteStates && noteStates[h.key]} />
              {Array.from({ length: el.dots }).map((_, d) => (
                <circle key={d} className="sr-ink" cx={el.x + 2 * HEAD_W + 0.55 + d * 0.55} cy={dotY(h.y)} r={0.19} />
              ))}
            </g>
          ))}
          {el.articulation && (
            <text
              className="sr-articulation"
              x={el.x + HEAD_W}
              y={el.stemUp ? el.yBottom + 1.5 : el.yTop - 1.1}
              textAnchor="middle"
            >
              {el.articulation === 'staccato' ? '.' : el.articulation === 'accent' ? '>' : '–'}
            </text>
          )}
          {el.fingering != null && (
            <text className="sr-fingering" x={el.x + HEAD_W} y={el.yTop - 1.3} textAnchor="middle">{el.fingering}</text>
          )}
          {el.dynamic && (
            <text className="sr-dynamic" x={el.x} y={el.top + 7.6}>{el.dynamic}</text>
          )}
          {el.tuplet && el.onset % 48 === 0 && (
            <text className="sr-tuplet" x={el.x + HEAD_W} y={el.stemUp ? el.yTop - 4.2 : el.yBottom + 4.6} textAnchor="middle">3</text>
          )}
        </g>
      );
    }
    default:
      return null;
  }
}

// Draw order matters: beams and stems sit under noteheads, staff lines under all.
const ORDER = {
  staff: 0, brace: 1, barline: 2, clef: 3, accidental: 4, timesig: 4,
  measureNumber: 5, beam: 6, stem: 6, flag: 6, tie: 7, slur: 7, rest: 8, note: 9,
};

export default function Staff({ layout, noteStates, playhead, curtain, className }) {
  const sorted = useMemo(
    () => layout.systems.map((sys) => [...sys.elements].sort((a, b) => (ORDER[a.t] ?? 5) - (ORDER[b.t] ?? 5))),
    [layout],
  );

  const scale = layout.scale;
  return (
    <svg
      className={`sr-score ${className || ''}`}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      width="100%"
      style={{ aspectRatio: `${layout.width} / ${layout.height}`, ['--sr-scale']: scale }}
      role="img"
      aria-label="Generated sight-reading exercise"
    >
      {playhead && (
        <rect
          className="sr-playhead"
          x={playhead.x - 0.35}
          y={playhead.y - 1.5}
          width={0.7}
          height={playhead.height}
          rx={0.35}
        />
      )}
      {sorted.map((els, si) => (
        <g key={si}>
          {els.map((el, i) => (
            <Element key={`${el.t}-${i}`} el={el} noteStates={noteStates} />
          ))}
        </g>
      ))}
      {curtain && (
        <g className="sr-curtain" aria-hidden="true">
          {curtain.rects.map((r, i) => (
            <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} />
          ))}
          {curtain.edge && (
            <line
              className="sr-curtain-edge"
              x1={curtain.edge.x} y1={curtain.edge.y}
              x2={curtain.edge.x} y2={curtain.edge.y + curtain.edge.h}
            />
          )}
        </g>
      )}
    </svg>
  );
}
