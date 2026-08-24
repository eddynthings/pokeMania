"use client";

/**
 * Brand primitives. Everything else comes from Phosphor so stroke weight and
 * corner treatment stay consistent across the app.
 */
export function PokeBall({
  size = 22,
  spinning = false,
  className = "",
}: {
  size?: number;
  spinning?: boolean;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`${spinning ? "pokeball-spin" : ""} ${className}`.trim()}
    >
      <circle cx="16" cy="16" r="14.5" fill="#fff" stroke="#1b1f27" strokeWidth="2" />
      <path
        d="M1.5 16A14.5 14.5 0 0 1 30.5 16Z"
        fill="#d94f45"
        stroke="#1b1f27"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M1.5 16h29" stroke="#1b1f27" strokeWidth="2.4" />
      <circle cx="16" cy="16" r="5" fill="#fff" stroke="#1b1f27" strokeWidth="2.4" />
      <circle cx="16" cy="16" r="1.9" fill="#1b1f27" />
    </svg>
  );
}

/** Credit token: a coin stamped with the ball mark. */
export function CreditToken({ size = 17 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#f7d67a" stroke="#b23b33" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="7.4" fill="#fbe9b4" stroke="#d94f45" strokeWidth="1.1" />
      <path d="M4.6 12a7.4 7.4 0 0 1 14.8 0Z" fill="#d94f45" />
      <path d="M4.6 12h14.8" stroke="#b23b33" strokeWidth="1.3" />
      <circle cx="12" cy="12" r="2.5" fill="#fff" stroke="#b23b33" strokeWidth="1.2" />
    </svg>
  );
}
