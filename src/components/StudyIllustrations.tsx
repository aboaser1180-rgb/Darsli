export function HeroBooksCalendarIllustration() {
  return (
    <svg
      viewBox="0 0 220 180"
      className="w-40 h-32 sm:w-48 sm:h-40 shrink-0 select-none drop-shadow-sm"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="haloGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#DBEAFE" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#EFF6FF" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id="bookBlue" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id="capNavy" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
      </defs>

      {/* Soft Circular Backdrop */}
      <circle cx="115" cy="94" r="76" fill="url(#haloGrad)" />

      {/* Accent Spark Strokes */}
      <path d="M196 36 L206 28 M200 48 L212 45" stroke="#2563EB" strokeWidth="3" strokeLinecap="round" />

      {/* Bottom Book */}
      <rect x="64" y="122" width="114" height="24" rx="8" fill="#1D4ED8" />
      <rect x="74" y="127" width="96" height="14" rx="4" fill="#EFF6FF" />
      <rect x="64" y="122" width="16" height="24" rx="6" fill="#1E40AF" />

      {/* Middle Book */}
      <rect x="72" y="98" width="102" height="24" rx="8" fill="url(#bookBlue)" />
      <rect x="82" y="103" width="84" height="14" rx="4" fill="#FFFFFF" />
      <rect x="72" y="98" width="16" height="24" rx="6" fill="#2563EB" />

      {/* Graduation Cap */}
      <g transform="translate(82, 28)">
        <path d="M48 6 L96 24 L48 42 L0 24 Z" fill="url(#capNavy)" />
        <path d="M20 31 V48 C20 55 76 55 76 48 V31 L48 42 Z" fill="#1E40AF" />
        <circle cx="48" cy="24" r="4" fill="#FBBF24" />
        <path d="M84 29 V50" stroke="#FBBF24" strokeWidth="3" strokeLinecap="round" />
        <circle cx="84" cy="53" r="4.5" fill="#F59E0B" />
      </g>

      {/* Tilted Study Checklist Calendar */}
      <g transform="translate(26, 62) rotate(-10)">
        <rect x="0" y="10" width="76" height="82" rx="14" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="2.5" />
        <rect x="0" y="10" width="76" height="22" rx="10" fill="#60A5FA" />
        <rect x="14" y="2" width="8" height="16" rx="4" fill="#1E40AF" />
        <rect x="34" y="2" width="8" height="16" rx="4" fill="#1E40AF" />
        <rect x="54" y="2" width="8" height="16" rx="4" fill="#1E40AF" />

        {/* Checklist Boxes */}
        <rect x="12" y="42" width="16" height="16" rx="4" fill="#DBEAFE" />
        <path d="M16 50 L19 53 L25 46" stroke="#2563EB" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />

        <rect x="34" y="42" width="16" height="16" rx="4" fill="#DBEAFE" />
        <path d="M38 50 L41 53 L47 46" stroke="#2563EB" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />

        <rect x="54" y="42" width="12" height="16" rx="4" fill="#EFF6FF" />

        <rect x="12" y="65" width="16" height="16" rx="4" fill="#EFF6FF" />
        <rect x="34" y="65" width="16" height="16" rx="4" fill="#DBEAFE" />
        <path d="M38 73 L41 76 L47 69" stroke="#2563EB" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function RobotBookIllustration() {
  return (
    <svg
      viewBox="0 0 180 180"
      className="w-32 h-32 sm:w-40 sm:h-40 shrink-0 select-none drop-shadow-md"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="robotGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#93C5FD" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="robotBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#DBEAFE" />
        </linearGradient>
      </defs>

      <circle cx="90" cy="95" r="78" fill="url(#robotGlow)" />

      {/* Sparkle strokes */}
      <path d="M22 58 L32 64 M18 76 L30 76 M148 56 L158 50" stroke="#93C5FD" strokeWidth="3" strokeLinecap="round" />

      {/* Graduation Cap */}
      <g transform="translate(42, 14)">
        <path d="M48 4 L92 18 L48 32 L4 18 Z" fill="#1E293B" />
        <path d="M24 23 V36 C24 41 72 41 72 36 V23 L48 32 Z" fill="#334155" />
        <path d="M84 21 V39" stroke="#FBBF24" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="84" cy="42" r="3.5" fill="#F59E0B" />
      </g>

      {/* Robot Head */}
      <rect x="44" y="44" width="92" height="66" rx="28" fill="url(#robotBody)" />
      {/* Ear Antennae */}
      <rect x="36" y="68" width="10" height="20" rx="5" fill="#93C5FD" />
      <rect x="134" y="68" width="10" height="20" rx="5" fill="#93C5FD" />

      {/* Visor Screen */}
      <rect x="55" y="57" width="70" height="40" rx="16" fill="#0F172A" />
      {/* Happy Eyes */}
      <path d="M70 76 Q75 68 80 76" stroke="#38BDF8" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <path d="M100 76 Q105 68 110 76" stroke="#38BDF8" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      {/* Smile */}
      <path d="M84 85 Q90 91 96 85" stroke="#60A5FA" strokeWidth="2.5" fill="none" strokeLinecap="round" />

      {/* Robot Torso */}
      <rect x="58" y="112" width="64" height="36" rx="16" fill="url(#robotBody)" />

      {/* Open Glowing Book */}
      <g transform="translate(36, 118)">
        <path d="M54 12 C38 4 18 4 4 12 V44 C18 36 38 36 54 44 Z" fill="#FFFFFF" stroke="#93C5FD" strokeWidth="2" />
        <path d="M54 12 C70 4 90 4 104 12 V44 C90 36 70 36 54 44 Z" fill="#EFF6FF" stroke="#93C5FD" strokeWidth="2" />
        <line x1="54" y1="12" x2="54" y2="44" stroke="#3B82F6" strokeWidth="2.5" />
        <line x1="16" y1="22" x2="40" y2="20" stroke="#BFDBFE" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="16" y1="30" x2="38" y2="28" stroke="#BFDBFE" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="68" y1="20" x2="92" y2="22" stroke="#BFDBFE" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="70" y1="28" x2="92" y2="30" stroke="#BFDBFE" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function GoldenTrophyIllustration() {
  return (
    <svg
      viewBox="0 0 120 120"
      className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 select-none drop-shadow-md"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="goldCup" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FDE047" />
          <stop offset="55%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>

      {/* Celebratory Sparks */}
      <path d="M95 34 L108 26 M98 52 L114 52 M94 68 L106 76" stroke="#2563EB" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M84 18 L90 10" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" />

      <g transform="translate(8, 12) rotate(-12 50 55)">
        {/* Handles */}
        <path d="M26 28 C12 28 12 52 28 54" fill="none" stroke="#F59E0B" strokeWidth="6" strokeLinecap="round" />
        <path d="M74 28 C88 28 88 52 72 54" fill="none" stroke="#F59E0B" strokeWidth="6" strokeLinecap="round" />

        {/* Cup Body */}
        <path d="M24 20 H76 L70 58 C68 70 32 70 30 58 Z" fill="url(#goldCup)" />
        {/* Rim */}
        <rect x="20" y="16" width="60" height="8" rx="4" fill="#FDE047" />
        {/* Star */}
        <path
          d="M50 30 L53.5 37 L61 38 L55.5 43.5 L57 51 L50 47.5 L43 51 L44.5 43.5 L39 38 L46.5 37 Z"
          fill="#FEF9C3"
        />
        {/* Stem & Base */}
        <rect x="44" y="66" width="12" height="14" fill="#D97706" />
        <rect x="30" y="80" width="40" height="14" rx="4" fill="#78350F" />
        <rect x="36" y="83" width="28" height="4" rx="2" fill="#B45309" />
      </g>
    </svg>
  );
}
