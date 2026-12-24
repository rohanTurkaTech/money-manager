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
      className={`shrink-0 shadow-md rounded-2xl ${className}`}
    >
      <defs>
        <linearGradient id="mmVaultBg" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0F766E" />
          <stop offset="55%" stopColor="#065F46" />
          <stop offset="100%" stopColor="#022C22" />
        </linearGradient>
        <linearGradient id="mmGoldCoin" x1="20" y1="10" x2="44" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="50%" stopColor="#FACC15" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>

      {/* Outer Badge */}
      <rect width="64" height="64" rx="16" fill="url(#mmVaultBg)" />
      <rect x="2.5" y="2.5" width="59" height="59" rx="13.5" stroke="#34D399" strokeOpacity="0.35" strokeWidth="1.5" />

      {/* Rising Finance Bars at Bottom */}
      <rect x="14" y="42" width="7" height="10" rx="2.5" fill="#5EEAD4" fillOpacity="0.85" />
      <rect x="24" y="37" width="7" height="15" rx="2.5" fill="#99F6E4" fillOpacity="0.95" />
      <rect x="34" y="32" width="7" height="20" rx="2.5" fill="#FFFFFF" />
      <rect x="44" y="26" width="7" height="26" rx="2.5" fill="#FDE047" />

      {/* Floating Gold Rupee Emblem */}
      <circle cx="24" cy="21" r="11.5" fill="url(#mmGoldCoin)" stroke="#FEF9C3" strokeWidth="1.5" />
      <text
        x="24"
        y="25.5"
        textAnchor="middle"
        fill="#78350F"
        fontSize="14"
        fontWeight="900"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        ₹
      </text>
    </svg>
  );
}
