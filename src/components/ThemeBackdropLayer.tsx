import React, { useMemo } from 'react';
import { useTheme } from '../contexts/ThemeContext';

const STAR_COORDS = [
  { top: '8%', left: '12%', size: 2.5, delay: '0s', dur: '3.6s' },
  { top: '14%', left: '28%', size: 2, delay: '0.8s', dur: '4.2s' },
  { top: '10%', left: '46%', size: 3, delay: '1.4s', dur: '3.2s' },
  { top: '18%', left: '63%', size: 2, delay: '0.3s', dur: '4.8s' },
  { top: '9%', left: '78%', size: 2.5, delay: '1.9s', dur: '3.9s' },
  { top: '24%', left: '89%', size: 2, delay: '0.6s', dur: '4.5s' },
  { top: '29%', left: '19%', size: 1.8, delay: '1.1s', dur: '4.1s' },
  { top: '34%', left: '74%', size: 2.2, delay: '2.1s', dur: '3.7s' },
  { top: '42%', left: '8%', size: 2, delay: '1.6s', dur: '4.4s' },
  { top: '22%', left: '38%', size: 1.8, delay: '2.4s', dur: '4.0s' },
  { top: '38%', left: '54%', size: 2, delay: '0.9s', dur: '5.0s' },
  { top: '48%', left: '92%', size: 2.4, delay: '1.2s', dur: '3.8s' },
  { top: '5%', left: '91%', size: 2, delay: '2.0s', dur: '4.3s' },
  { top: '16%', left: '5%', size: 2.2, delay: '0.4s', dur: '3.5s' },
  { top: '58%', left: '14%', size: 1.8, delay: '1.7s', dur: '4.6s' },
  { top: '52%', left: '81%', size: 2, delay: '2.3s', dur: '4.0s' },
];

export const ThemeBackdropLayer: React.FC = () => {
  const { activePastelTheme } = useTheme();

  const accentOrbs = useMemo(() => {
    if (!activePastelTheme) return null;
    const [c1, c2, c3] = activePastelTheme.swatchColors;
    return { c1, c2, c3 };
  }, [activePastelTheme]);

  if (!activePastelTheme || !accentOrbs) return null;

  const isDark = activePastelTheme.isDark;
  const style = activePastelTheme.backdropStyle;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden transition-colors duration-700"
      style={{ background: activePastelTheme.vars.bgGradient }}
    >
      {/* Soft atmospheric colour washes */}
      <div
        className="absolute -top-32 -left-24 w-[46vw] h-[46vw] max-w-[620px] max-h-[620px] rounded-full blur-3xl opacity-55 tm-float-slow"
        style={{ background: accentOrbs.c1 }}
      />
      <div
        className="absolute top-[18%] -right-24 w-[42vw] h-[42vw] max-w-[560px] max-h-[560px] rounded-full blur-3xl opacity-50 tm-float-slow-reverse"
        style={{ background: accentOrbs.c2 }}
      />
      <div
        className="absolute -bottom-28 left-[22%] w-[48vw] h-[48vw] max-w-[660px] max-h-[660px] rounded-full blur-3xl opacity-45 tm-float-slow"
        style={{ background: accentOrbs.c3 }}
      />

      {/* Gentle cloud puffs for sky / morning / evening pastel themes */}
      {style === 'clouds' && (
        <div className="absolute inset-0 opacity-55">
          <div className="absolute top-[12%] left-[8%] w-52 h-16 rounded-full bg-white/75 blur-md tm-drift-right" />
          <div className="absolute top-[10%] left-[12%] w-32 h-14 rounded-full bg-white/80 blur-md tm-drift-right" />
          <div className="absolute top-[22%] right-[10%] w-64 h-18 rounded-full bg-white/65 blur-lg tm-drift-left" />
          <div className="absolute top-[64%] left-[4%] w-56 h-16 rounded-full bg-white/55 blur-lg tm-drift-right" />
          <div className="absolute bottom-[12%] right-[14%] w-72 h-20 rounded-full bg-white/50 blur-xl tm-drift-left" />
        </div>
      )}

      {/* Soft wave ribbons for aqua / ocean / afternoon themes */}
      {style === 'waves' && (
        <svg
          className="absolute bottom-0 left-0 right-0 w-full h-56 opacity-45"
          viewBox="0 0 1440 220"
          preserveAspectRatio="none"
        >
          <path
            d="M0,120 C280,190 520,50 820,125 C1100,195 1280,85 1440,120 L1440,220 L0,220 Z"
            fill="rgba(255,255,255,0.45)"
          />
          <path
            d="M0,155 C340,95 620,210 960,145 C1200,100 1340,175 1440,155 L1440,220 L0,220 Z"
            fill="rgba(255,255,255,0.35)"
          />
        </svg>
      )}

      {/* Soft aurora ribbons */}
      {style === 'aurora' && (
        <div
          className="absolute -top-12 left-[-10%] right-[-10%] h-[55vh] opacity-40 blur-3xl tm-float-slow"
          style={{
            background:
              'linear-gradient(105deg, rgba(164, 224, 245, 0.7) 0%, rgba(206, 178, 250, 0.7) 50%, rgba(164, 242, 218, 0.65) 100%)',
          }}
        />
      )}

      {/* Subtle twinkling stars & soft crescent glow for Starlit Night */}
      {style === 'stars' && (
        <div className="absolute inset-0">
          {STAR_COORDS.map((star, idx) => (
            <span
              key={idx}
              className="absolute rounded-full bg-white tm-twinkle"
              style={{
                top: star.top,
                left: star.left,
                width: `${star.size}px`,
                height: `${star.size}px`,
                animationDelay: star.delay,
                animationDuration: star.dur,
              }}
            />
          ))}
          <div
            className="absolute top-[11%] right-[12%] w-16 h-16 rounded-full opacity-90"
            style={{
              background: 'radial-gradient(circle at 35% 35%, #FFFDF2, #E6DCF8 70%, transparent 72%)',
              boxShadow: '0 0 42px 12px rgba(214, 202, 252, 0.28)',
            }}
          />
        </div>
      )}

      {/* Minimal floating travel-inspired SVG motif (paper plane & compass sparkle) */}
      <svg
        className={`hidden md:block absolute top-[20%] right-[7%] w-16 h-16 opacity-25 tm-float-slow ${
          isDark ? 'text-white' : 'text-[#4A4660]'
        }`}
        viewBox="0 0 64 64"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M56 10L8 29l18 7 7 18L56 10z" />
        <path d="M26 36l30-26" />
      </svg>

      <svg
        className={`hidden md:block absolute bottom-[18%] left-[5%] w-12 h-12 opacity-20 tm-float-slow-reverse ${
          isDark ? 'text-white' : 'text-[#4A4660]'
        }`}
        viewBox="0 0 48 48"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="24" cy="24" r="18" />
        <path d="M24 10l4 10 10 4-10 4-4 10-4-10-10-4 10-4 4-10z" />
      </svg>
    </div>
  );
};
