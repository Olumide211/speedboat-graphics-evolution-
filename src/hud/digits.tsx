import React from 'react';
import { DIGIT_BITMAPS, digitRuns } from '../engine/geom';

// ===== SECTION: procedural retro digits for the bottom-left year label =====
// Everything is drawn as SVG shapes from local data: no fonts, no network.

const H = 58; // digit height in px
const ADV = 6; // advance per digit in cells (5 cells + 1 gap)

/** 5x7 block digits, one <rect> per horizontal run. */
export const PixelDigits: React.FC<{
  text: string;
  cell: number;
  fill: string | ((row: number, col: number, digit: number) => string);
  shadow?: string;
  shadowOffset?: [number, number];
  skew?: number;
  stroke?: string;
  strokeWidth?: number;
}> = ({ text, cell, fill, shadow, shadowOffset = [1, 1], skew = 0, stroke, strokeWidth = 0 }) => {
  const width = (text.length * ADV - 1) * cell;
  const rects: React.ReactNode[] = [];
  const draw = (dx: number, dy: number, props: Record<string, unknown>, keyPrefix: string): void => {
    text.split('').forEach((ch, i) => {
      for (const [r, c0, c1] of digitRuns(ch)) {
        rects.push(
          <rect
            key={keyPrefix + i + '_' + r + '_' + c0}
            x={i * ADV * cell + c0 * cell + dx}
            y={r * cell + dy}
            width={(c1 - c0) * cell + 0.02}
            height={cell + 0.02}
            {...props}
          />,
        );
      }
    });
  };
  if (shadow) draw(shadowOffset[0] * cell, shadowOffset[1] * cell, { fill: shadow }, 's');
  draw(0, 0, { fill: typeof fill === 'string' ? fill : undefined, stroke, strokeWidth }, 'f');
  if (typeof fill !== 'string') {
    // per-cell colours: redraw cell by cell
    rects.length = shadow ? rects.length / 2 : rects.length;
    text.split('').forEach((ch, i) => {
      const bmp = DIGIT_BITMAPS[ch];
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 5; c++) {
          if (bmp[r][c] !== '1') continue;
          rects.push(<rect key={'c' + i + '_' + r + '_' + c} x={i * ADV * cell + c * cell} y={r * cell} width={cell + 0.02} height={cell + 0.02} fill={fill(r, c, i)} />);
        }
      }
    });
  }
  return (
    <svg width={width + Math.abs(skew) * H} height={H} style={{ display: 'block', overflow: 'visible' }}>
      <g transform={`translate(${Math.abs(skew) * H}, 0) skewX(${-skew * 57.3})`}>{rects}</g>
    </svg>
  );
};

const VECTOR_STROKES: Record<string, number[][][]> = {
  '0': [[[0, 0], [4, 0], [4, 6], [0, 6], [0, 0]]],
  '1': [[[1, 1], [2, 0], [2, 6]], [[1, 6], [3, 6]]],
  '2': [[[0, 0], [4, 0], [4, 3], [0, 3], [0, 6], [4, 6]]],
  '3': [[[0, 0], [4, 0], [4, 6], [0, 6]], [[1, 3], [4, 3]]],
  '4': [[[0, 0], [0, 3], [4, 3]], [[4, 0], [4, 6]]],
  '5': [[[4, 0], [0, 0], [0, 3], [4, 3], [4, 6], [0, 6]]],
  '6': [[[4, 0], [0, 0], [0, 6], [4, 6], [4, 3], [0, 3]]],
  '7': [[[0, 0], [4, 0], [2, 6]]],
  '8': [[[0, 0], [4, 0], [4, 6], [0, 6], [0, 0]], [[0, 3], [4, 3]]],
  '9': [[[4, 3], [0, 3], [0, 0], [4, 0], [4, 6], [0, 6]]],
};

/** Vector-display digits: glowing polylines. */
export const VectorDigits: React.FC<{ text: string }> = ({ text }) => {
  const u = H / 6;
  const adv = 5.4 * u;
  const width = text.length * adv;
  const paths: string[] = [];
  text.split('').forEach((ch, i) => {
    for (const stroke of VECTOR_STROKES[ch] ?? []) {
      paths.push(stroke.map(([x, y], j) => `${j === 0 ? 'M' : 'L'}${(i * adv + 0.2 * u + x * u).toFixed(1)} ${(y * u).toFixed(1)}`).join(' '));
    }
  });
  const d = paths.join(' ');
  return (
    <svg width={width} height={H} style={{ display: 'block', overflow: 'visible' }}>
      <path d={d} fill="none" stroke="#19e6ff" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" opacity={0.22} />
      <path d={d} fill="none" stroke="#28ff8a" strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" opacity={0.55} />
      <path d={d} fill="none" stroke="#c8ffe2" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

/** Glossy metallic-blue early-2000s digits. */
export const GlossyDigits: React.FC<{ text: string }> = ({ text }) => (
  <svg width={text.length * 37} height={H + 8} style={{ display: 'block', overflow: 'visible' }}>
    <defs>
      <linearGradient id="hudGloss" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f2fbff" />
        <stop offset="0.42" stopColor="#6fc0ff" />
        <stop offset="0.5" stopColor="#1c55c8" />
        <stop offset="0.56" stopColor="#3f8cf0" />
        <stop offset="1" stopColor="#0b2a7a" />
      </linearGradient>
    </defs>
    <text
      x={2}
      y={H - 5}
      fontFamily='"DejaVu Sans", "Liberation Sans", system-ui, sans-serif'
      fontWeight={800}
      fontStyle="italic"
      fontSize={62}
      letterSpacing={1}
      fill="#04123a"
      transform="translate(3,4)"
    >
      {text}
    </text>
    <text
      x={2}
      y={H - 5}
      fontFamily='"DejaVu Sans", "Liberation Sans", system-ui, sans-serif'
      fontWeight={800}
      fontStyle="italic"
      fontSize={62}
      letterSpacing={1}
      fill="url(#hudGloss)"
      stroke="#bfe6ff"
      strokeWidth={1.2}
    >
      {text}
    </text>
  </svg>
);

export { ADV };
