/**
 * Ilustración decorativa de la tarjeta de un depósito. Hay tres escenas que se reparten por orden (estanterías,
 * portón con camión y pallets apilados), todas con los colores del sistema. El movimiento es lento y se apaga con
 * prefers-reduced-motion.
 */
export function WarehouseScene({ variant }: { variant: number }) {
  const scene = ((variant % 3) + 3) % 3;
  return (
    <span className={`wh-scene is-${scene}`} aria-hidden="true">
      <svg viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice">
        <rect width="320" height="96" className="wh-sky" />
        <rect y="62" width="320" height="34" className="wh-floor" />
        <path d="M0 62h320" className="wh-line" />
        {scene === 0 ? (
          <>
            <g className="wh-structure" fill="none" strokeWidth="2">
              <rect x="22" y="16" width="80" height="46" rx="2" />
              <rect x="118" y="16" width="80" height="46" rx="2" />
              <rect x="214" y="16" width="80" height="46" rx="2" />
              <path d="M22 31h80M22 46h80M118 31h80M118 46h80M214 31h80M214 46h80" />
            </g>
            <g className="wh-goods">
              <rect x="28" y="20" width="24" height="9" rx="1" />
              <rect x="58" y="35" width="24" height="9" rx="1" />
              <rect x="124" y="20" width="24" height="9" rx="1" />
              <rect x="154" y="20" width="24" height="9" rx="1" />
              <rect x="124" y="50" width="24" height="9" rx="1" />
              <rect x="220" y="35" width="24" height="9" rx="1" />
            </g>
            <g className="wh-bob wh-vehicle">
              <rect x="150" y="66" width="34" height="14" rx="2" />
              <rect x="176" y="58" width="5" height="22" />
              <circle cx="158" cy="82" r="4" className="wh-wheel" />
              <circle cx="176" cy="82" r="4" className="wh-wheel" />
            </g>
          </>
        ) : scene === 1 ? (
          <>
            <rect x="28" y="20" width="120" height="42" rx="3" className="wh-structure-fill" />
            <rect x="64" y="32" width="48" height="30" className="wh-door" />
            <path d="M88 32v30" className="wh-line" />
            <g className="wh-vehicle">
              <rect x="176" y="34" width="66" height="26" rx="3" />
              <path d="M242 44h22l12 12v4h-34z" />
              <circle cx="196" cy="64" r="5" className="wh-wheel" />
              <circle cx="232" cy="64" r="5" className="wh-wheel" />
              <circle cx="262" cy="64" r="5" className="wh-wheel" />
            </g>
          </>
        ) : (
          <>
            <circle className="wh-bob wh-sun" cx="262" cy="26" r="13" />
            <g className="wh-goods">
              <rect x="26" y="46" width="52" height="12" rx="1.5" />
              <rect x="26" y="34" width="52" height="12" rx="1.5" />
              <rect x="92" y="50" width="44" height="12" rx="1.5" />
              <rect x="150" y="50" width="44" height="12" rx="1.5" />
            </g>
            <path d="M31 58v4M47 58v4M63 58v4M77 58v4M97 62v2M131 62v2M155 62v2M189 62v2" className="wh-line" />
          </>
        )}
        <g className="wh-mist">
          <ellipse cx="100" cy="76" rx="120" ry="8" />
          <ellipse cx="260" cy="82" rx="90" ry="6" />
        </g>
      </svg>
    </span>
  );
}
