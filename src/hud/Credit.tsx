import React from 'react';
import { useCurrentFrame } from 'remotion';
import { CREDIT_LAYOUT, CREDIT_TEXT, creditOpacityAt } from '../timeline';

// ===== SECTION: bottom-right credit (frames 666-719 only) =====
export const Credit: React.FC = () => {
  const frame = useCurrentFrame();
  const opacity = creditOpacityAt(frame);
  if (opacity <= 0) return null;
  return (
    <div
      style={{
        position: 'absolute',
        right: CREDIT_LAYOUT.right,
        bottom: CREDIT_LAYOUT.bottom,
        fontSize: CREDIT_LAYOUT.size,
        fontFamily: 'system-ui, "DejaVu Sans", "Liberation Sans", sans-serif',
        fontWeight: 500,
        letterSpacing: 1.2,
        color: '#fff',
        opacity,
        textShadow: '0 1px 6px rgba(0,0,0,0.6)',
      }}
    >
      {CREDIT_TEXT}
    </div>
  );
};
