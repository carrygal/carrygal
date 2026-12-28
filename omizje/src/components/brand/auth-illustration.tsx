/** Decorative top-down venue drawing for the sign-in screens (purely illustrative). */
export function AuthIllustration() {
  const round = (cx: number, cy: number, seats: number, r = 46) => {
    const chairs = Array.from({ length: seats }, (_, i) => {
      const a = (i / seats) * Math.PI * 2 - Math.PI / 2;
      const d = r + 17;
      return { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, deg: (a * 180) / Math.PI + 90 };
    });
    return (
      <g key={`${cx}-${cy}`}>
        {chairs.map((c, i) => (
          <rect key={i} x={c.x - 10} y={c.y - 8} width="20" height="16" rx="5" fill="#fff" stroke="#d5ccbf" strokeWidth="1.2" transform={`rotate(${c.deg} ${c.x} ${c.y})`} />
        ))}
        <circle cx={cx} cy={cy} r={r} fill="#fff" stroke="#cfc5b7" strokeWidth="1.4" />
        <circle cx={cx} cy={cy} r={r - 7} fill="none" stroke="#ece6dd" strokeWidth="1" />
      </g>
    );
  };
  return (
    <div className="absolute inset-0 paper-grain">
      <svg viewBox="0 0 640 760" className="absolute inset-0 size-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <rect x="40" y="60" width="560" height="640" rx="6" fill="#faf8f4" stroke="#c9bfb1" strokeWidth="5" />
        {/* windows */}
        {[140, 300, 460].map((x) => (
          <g key={x}>
            <rect x={x} y="56" width="70" height="9" fill="#faf8f4" />
            <line x1={x} y1="58" x2={x + 70} y2="58" stroke="#a9b8c4" strokeWidth="2" />
            <line x1={x} y1="63" x2={x + 70} y2="63" stroke="#a9b8c4" strokeWidth="2" />
          </g>
        ))}
        {/* entrance */}
        <rect x="280" y="694" width="80" height="12" fill="#faf8f4" />
        <path d="M280 700 A 60 60 0 0 1 340 640" fill="none" stroke="#c9bfb1" strokeWidth="1.2" strokeDasharray="3 4" />
        <line x1="280" y1="700" x2="280" y2="640" stroke="#b9a996" strokeWidth="2" />
        {/* dance floor */}
        <g>
          <rect x="245" y="330" width="150" height="120" rx="2" fill="#efe8dd" stroke="#d8ccbb" />
          {Array.from({ length: 5 }).map((_, i) => (
            <line key={i} x1={245 + (i + 1) * 25} y1="330" x2={245 + (i + 1) * 25} y2="450" stroke="#e2d8c9" />
          ))}
          <text x="320" y="395" textAnchor="middle" fontFamily="var(--font-sans)" fontSize="11" letterSpacing="2" fill="#a2968a">
            PLESIŠČE
          </text>
        </g>
        {/* head table */}
        <g>
          {Array.from({ length: 6 }).map((_, i) => (
            <rect key={i} x={226 + i * 33} y="98" width="22" height="16" rx="5" fill="#fff" stroke="#d5ccbf" strokeWidth="1.2" />
          ))}
          <rect x="210" y="120" width="220" height="44" rx="4" fill="#fff" stroke="#cfc5b7" strokeWidth="1.4" />
          <circle cx="320" cy="142" r="5" fill="var(--color-clay-200)" />
        </g>
        {round(140, 270, 8)}
        {round(500, 270, 8)}
        {round(130, 520, 8)}
        {round(510, 520, 8)}
        {round(320, 575, 6, 38)}
        {/* bar */}
        <rect x="70" y="640" width="120" height="30" rx="15" fill="#e9e1d4" stroke="#d3c7b6" />
        <text x="130" y="659" textAnchor="middle" fontFamily="var(--font-sans)" fontSize="10" letterSpacing="2" fill="#998c7d">
          ŠANK
        </text>
        {/* highlighted seat */}
        <circle cx="140" cy="207" r="15" fill="none" stroke="var(--color-pine-500)" strokeWidth="1.6" />
      </svg>
      <div className="absolute inset-x-10 bottom-10 rounded-xl border border-line bg-surface/90 p-6 shadow-md backdrop-blur-sm">
        <p className="font-display text-[26px] font-medium leading-snug text-ink">Vsak gost na svojem mestu.</p>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">
          Vabila, potrditve udeležbe, kdo kaj prinese in sedežni red – urejeno na enem mestu, brez preglednic in neskončnih sporočil.
        </p>
      </div>
    </div>
  );
}
