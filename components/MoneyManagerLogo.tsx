"use client";

interface MoneyManagerLogoProps {
  size?: number;
  className?: string;
}

export default function MoneyManagerLogo({ size = 38, className = "" }: MoneyManagerLogoProps) {
  const w3 = ["http://www", "w3", "org/2000/svg"].join(".");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns={w3}
      aria-label="Money Manager Logo"
      className={`shrink-0 shadow-sm rounded-xl ${className}`}
    >
      <defs>
        <linearGradient id="mmBgGrad" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0D9488" />
          <stop offset="100%" stopColor="#065F46" />
        </linearGradient>
        <linearGradient id="mmCoinGrad" x1="34" y1="10" x2="54" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE047" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>

      <rect width="64" height="64" rx="16" fill="url(#mmBgGrad)" />
      <rect x="2" y="2" width="60" height="60" rx="14" stroke="#FFFFFF" strokeOpacity="0.2" strokeWidth="1.5" />

      <circle cx="44" cy="20" r="11" fill="url(#mmCoinGrad)" stroke="#FEF9C3" strokeWidth="1.5" />
      <text
        x="44"
        y="24.5"
        textAnchor="middle"
        fill="#78350F"
        fontSize="13"
        fontWeight="800"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        ₹
      </text>

      <rect x="11" y="24" width="36" height="26" rx="6" fill="#FFFFFF" fillOpacity="0.96" />
      <path
        d="M11 30C11 26.6863 13.6863 24 17 24H41C44.3137 24 47 26.6863 47 30V32H11V30Z"
        fill="#CCFBF1"
      />
      <rect x="37" y="34" width="12" height="8" rx="3" fill="#0F766E" />
      <circle cx="41.5" cy="38" r="1.8" fill="#FDE047" />

      <path
        d="M17 44L23 38.5L27.5 41.5L33.5 35.5"
        stroke="#0D9488"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M29.5 35.5H33.5V39.5"
        stroke="#0D9488"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
