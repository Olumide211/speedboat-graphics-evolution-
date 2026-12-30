import React from 'react';
import { useCurrentFrame } from 'remotion';
import { ERA_IDS, HUD_LAYOUT, hudOpacityAt, hudYearAt } from '../timeline';
import { GlossyDigits, PixelDigits, VectorDigits } from './digits';

// ===== SECTION: bottom-left year label, styled per era =====
const SANS = 'system-ui, "DejaVu Sans", "Liberation Sans", sans-serif';

function sansStyle(weight: number, shadow: string, spacing: number): React.CSSProperties {
  return {
    fontFamily: SANS,
    fontWeight: weight,
    fontSize: HUD_LAYOUT.height,
    lineHeight: HUD_LAYOUT.height + 'px',
    letterSpacing: spacing,
    color: '#fff',
    textShadow: shadow,
    fontVariantNumeric: 'tabular-nums',
  };
}

export const Hud: React.FC = () => {
  const frame = useCurrentFrame();
  const opacity = hudOpacityAt(frame);
  if (opacity <= 0) return null;
  const { value, era } = hudYearAt(frame);
  const text = String(value);
  let content: React.ReactNode;
  switch (ERA_IDS[era]) {
    case '1976':
      content = <PixelDigits text={text} cell={8} fill="#ffffff" />;
      break;
    case '1983':
      content = <VectorDigits text={text} />;
      break;
    case '1990':
      content = (
        <PixelDigits
          text={text}
          cell={8}
          fill={(row) => (row < 2 ? '#fff36b' : row < 4 ? '#ffb02e' : row < 6 ? '#f2602b' : '#c8243a')}
          shadow="#1b1030"
          shadowOffset={[1, 1]}
        />
      );
      break;
    case '1997':
      content = (
        <PixelDigits
          text={text}
          cell={8}
          fill={(row) => (row < 3 ? '#ffd27a' : row < 5 ? '#ff8a3c' : '#d4442a')}
          shadow="#2a0c08"
          shadowOffset={[1, 1]}
          skew={0.28}
        />
      );
      break;
    case '2004':
      content = <GlossyDigits text={text} />;
      break;
    case '2014':
      content = <div style={sansStyle(300, '0 2px 14px rgba(0,0,0,0.65)', 3)}>{text}</div>;
      break;
    default:
      content = <div style={sansStyle(600, '0 2px 12px rgba(0,0,0,0.5)', 4)}>{text}</div>;
  }
  return (
    <div style={{ position: 'absolute', left: HUD_LAYOUT.left, bottom: HUD_LAYOUT.bottom, height: HUD_LAYOUT.height, opacity }}>{content}</div>
  );
};
