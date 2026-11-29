const FAQS = [
  ["Is there a free plan?", "No. Starter is 30 €/month and includes 1 project."],
  ["What does Business add?", "Unlimited projects, SSO and an audit log for 50 €/month."],
  ["Can I switch plans later?", "Yes. Upgrade or downgrade any time; we prorate the difference."],
  ["How fast is fly, really?", "Fast enough that this FAQ was rewritten from a pencil scribble."],
] as const;

const FOOTER_LINKS = [
  ["Product", [["FAQ", "#faq"], ["Changelog", "#"], ["Integrations", "#"]]],
  ["Legal", [["Privacy", "#"], ["Terms", "#"], ["Imprint", "#"], ["Status", "#"]]],
] as const;

const GRASS = Array.from({ length: 36 }, (_, i) => {
  const jitter = (n: number) => (Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1;
  return {
    x: Math.round(i * 33.5 + 10 + Math.abs(jitter(1)) * 24),
    y: Math.round(250 + Math.abs(jitter(2)) * 42),
    h: Math.round(12 + Math.abs(jitter(3)) * 14),
  };
});

const AIRCRAFT = "M14 0C14-1.2 12-2 9-2L3-2-4-13H-7L-3-2-10-1.6-13-6H-15.5L-14-1V1L-15.5 6H-13L-10 1.6-3 2-7 13H-4L3 2H9C12 2 14 1.2 14 0Z";

const ROUTE = "M141 714 C260 660 400 590 500 515 S700 330 800 235 S900 90 940 20 L990 -50";

function PlaneRoute() {
  return (
    <svg className="plane-route" viewBox="0 0 960 760" preserveAspectRatio="none" aria-hidden="true">
      <g>
        <path className="aircraft" d={AIRCRAFT} />
        <ellipse className="cockpit" cx="10" cy="0" rx="2.2" ry="1.1" />
        <animateMotion dur="7s" repeatCount="indefinite" rotate="auto" path={ROUTE} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.35 1" />
        <animate attributeName="opacity" dur="7s" repeatCount="indefinite" values="0;1;1;0" keyTimes="0;0.08;0.85;1" />
      </g>
    </svg>
  );
}

function Landscape() {
  return (
    <svg className="dunes" viewBox="0 0 1200 300" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
          <line x1="0" y1="0" x2="0" y2="5" stroke="#1c3fb5" strokeWidth="1.1" opacity="0.5" />
        </pattern>
        <pattern id="hatch-fine" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
          <line x1="0" y1="0" x2="0" y2="4" stroke="#1c3fb5" strokeWidth="0.7" opacity="0.35" />
        </pattern>
      </defs>
      <circle cx="930" cy="70" r="38" fill="#f3e9d2" opacity="0.9" />
      <circle cx="930" cy="70" r="38" fill="url(#hatch-fine)" />
      <path d="M0 140 C110 105 210 128 320 96 S520 50 650 84 S830 26 920 18 S1070 70 1200 58 V300 H0Z" fill="#dfd0ab" />
      <path d="M0 140 C110 105 210 128 320 96 S520 50 650 84 S830 26 920 18 S1070 70 1200 58 V300 H0Z" fill="url(#hatch)" />
      <path d="M0 238 C210 214 390 232 580 220 S920 202 1200 218 V300 H0Z" fill="#f5ecd8" />
      <path d="M0 238 C210 214 390 232 580 220 S920 202 1200 218 V300 H0Z" fill="url(#hatch-fine)" />
      <g className="grass">
        {GRASS.map(({ x, y, h }) => (
          <path key={`${x}-${y}`} d={`M${x} ${y}l${-h * 0.3}-${h * 0.8}M${x} ${y}l0-${h}M${x} ${y}l${h * 0.35}-${h * 0.7}`} />
        ))}
      </g>
    </svg>
  );
}

const CLOUDS = [
  "M188 168a30 30 0 0 1 44-26a40 40 0 0 1 72 6a26 26 0 0 1 32 20z",
  "M36 236a24 24 0 0 1 35-20a33 33 0 0 1 59 6a22 22 0 0 1 27 14z",
  "M318 222a18 18 0 0 1 27-15a25 25 0 0 1 45 4a16 16 0 0 1 20 11z",
];

function HeroSky() {
  return (
    <svg className="hero-sky" viewBox="0 0 480 300" aria-hidden="true">
      <defs>
        <pattern id="sky-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
          <line x1="0" y1="0" x2="0" y2="5" stroke="#1c3fb5" strokeWidth="1.1" opacity="0.45" />
        </pattern>
        <pattern id="sky-fine" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
          <line x1="0" y1="0" x2="0" y2="4" stroke="#1c3fb5" strokeWidth="0.7" opacity="0.4" />
        </pattern>
      </defs>
      <circle cx="350" cy="104" r="52" fill="#f3e9d2" />
      <circle cx="350" cy="104" r="52" fill="url(#sky-fine)" />
      <circle cx="350" cy="104" r="64" className="sky-ring" />
      {CLOUDS.map((d) => (
        <g key={d}>
          <path d={d} fill="#f3e9d2" />
          <path d={d} fill="url(#sky-hatch)" />
        </g>
      ))}
      <path className="sky-trail" d="M24 286C110 250 170 270 240 226S380 196 452 132" />
      <path className="sky-plane" d="M452 132l-26 5l9 6l-2 10l7-7l9 4z" transform="translate(452 132) scale(2.1) translate(-452 -132)" />
      <g className="sky-birds">
        <path d="M120 96q6-6 12 0q6-6 12 0" />
        <path d="M150 74q4-4 8 0q4-4 8 0" />
        <path d="M96 122q3-3 6 0q3-3 6 0" />
      </g>
    </svg>
  );
}

const RINGS = Array.from({ length: 15 }, (_, i) => ({
  rx: 34 + i * 64,
  width: 5 + (i % 3) * 3.5,
  dash: `${5 + (i % 4) * 4} ${3 + (i % 3) * 3}`,
}));

const GROUND =
  "M0 78Q500 6 1000 78V226C950 240 905 222 850 232S760 250 700 236S600 220 540 234S440 252 380 238S270 222 210 236S110 250 60 234S15 226 0 232Z";

const SPECKS = Array.from({ length: 90 }, (_, i) => {
  const r = (n: number) => Math.abs((Math.sin(i * 91.7 + n * 47.3) * 43758.5453) % 1);
  const depth = r(2) ** 1.6;
  return { x: r(1) * 1000, y: 236 + depth * 22, size: 0.6 + (1 - depth) * 1.8, opacity: 0.85 - depth * 0.6 };
});

function HeroSwirl() {
  return (
    <div className="hero-swirl-wrap">
      <svg className="hero-swirl" viewBox="0 0 1000 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <defs>
          <clipPath id="swirl-ground">
            <path d={GROUND} />
          </clipPath>
          <filter id="swirl-brush" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="3" />
            <feDisplacementMap in="SourceGraphic" scale="7" />
          </filter>
        </defs>
        <path d={GROUND} fill="#f3e9d2" filter="url(#swirl-brush)" />
        <g clipPath="url(#swirl-ground)">
          <g filter="url(#swirl-brush)">
            {RINGS.map(({ rx, width, dash }, i) => (
              <ellipse
                key={rx}
                className={i % 2 ? "swirl-ring swirl-ring-reverse" : "swirl-ring"}
                cx="500"
                cy="188"
                rx={rx}
                ry={rx * 0.24}
                strokeWidth={width}
                strokeDasharray={dash}
              />
            ))}
          </g>
        </g>
        <g className="swirl-specks">
          {SPECKS.map(({ x, y, size, opacity }) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={size} opacity={opacity} />
          ))}
        </g>
      </svg>
      <svg className="hero-figure" viewBox="0 0 1000 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        {["ripple-1", "ripple-2", "ripple-3"].map((name) => (
          <ellipse key={name} cx="500" cy="192" rx="28" ry="6.7" className={`ripple ${name}`} />
        ))}
        <ellipse cx="500" cy="192" rx="26" ry="5" className="swirl-shadow" />
        <g transform="translate(500 192) scale(2.6) translate(-500 -192)">
          <g className="figure-hop">
            <g className="swirl-figure figure-sway">
              <rect x="497.5" y="181.5" width="1.9" height="10" rx="0.9" />
              <rect x="500.6" y="181.5" width="1.9" height="10" rx="0.9" />
              <path d="M495.4 171Q500 168.6 504.6 171L505.6 184H494.4Z" />
              <circle cx="500" cy="165.3" r="3.6" />
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}

function BuildStat() {
  const curve = "M8 46C40 44 50 10 80 10C108 10 120 28 136 33";
  return (
    <div className="stat">
      <div className="stat-head">
        <span>
          <svg className="stat-icon" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M9 1L3 9h4l-1 6 6-8H8z" />
          </svg>
          Build time
        </span>
        <span>Today · s</span>
      </div>
      <div className="stat-body">
        <div>
          <div className="stat-value">
            1.9<small>s</small>
            <span className="stat-delta">↓ 0.5 s</span>
          </div>
        </div>
        <svg className="stat-chart" viewBox="0 0 184 60" aria-hidden="true">
          <defs>
            <linearGradient id="stat-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#f3e9d2" stopOpacity="0.4" />
              <stop offset="1" stopColor="#f3e9d2" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1="8" x2="168" y1="10" y2="10" className="stat-guide" />
          <line x1="8" x2="168" y1="46" y2="46" className="stat-guide" />
          <line x1="136" x2="136" y1="6" y2="46" className="stat-guide" />
          <path d={`${curve}L136 46L8 46Z`} fill="url(#stat-fill)" />
          <path d={curve} className="stat-line" />
          <path d="M136 33C146 37 156 44 166 46" className="stat-line stat-forecast" />
          <line x1="106" x2="106" y1="6" y2="46" className="stat-mark-line" />
          <circle cx="106" cy="16.2" r="2.6" className="stat-mark" />
          <text x="112" y="14" className="stat-mark-label">2.5</text>
          <circle cx="80" cy="10" r="2.6" className="stat-peak" />
          <text x="80" y="5" className="stat-label">3.1</text>
          <circle cx="136" cy="33" r="7" className="stat-halo" />
          <circle cx="136" cy="33" r="3.4" className="stat-now" />
          <text x="178" y="12" className="stat-axis">3</text>
          <text x="178" y="48" className="stat-axis">0</text>
          {[["06", 8], ["12", 64], ["18", 120], ["21", 164]].map(([t, x]) => (
            <text key={t} x={x} y="58" className="stat-axis">{t}</text>
          ))}
        </svg>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <main>
      <PlaneRoute />
      <header className="topbar">
        <a className="wordmark" href="#">fly</a>
        <nav aria-label="Main">
          <a href="#faq">FAQ</a>
        </nav>
        <div className="topbar-actions">
          <a className="btn btn-light" href="#">Sign up</a>
          <a className="btn btn-glass" href="#">
            Book demo <span className="avatar" aria-hidden="true">F</span>
          </a>
        </div>
      </header>

      <section className="hero">
        <HeroSky />
        <h1>
          Ship faster with <span className="brand">fly</span>
          <span className="hero-sub">Scribble it, see it shipped.</span>
        </h1>
        <HeroSwirl />
      </section>

      <section id="faq" className="faq">
        <div className="faq-head">
          <svg className="faq-plane" viewBox="-16 -14 32 28" aria-hidden="true">
            <path className="aircraft" d={AIRCRAFT} />
          </svg>
          <BuildStat />
          <h2>FAQ</h2>
        </div>
        {FAQS.map(([question, answer], i) => (
          <details key={question} open={i === 0}>
            <summary>
              <span className="faq-num">{String(i + 1).padStart(2, "0")}</span>
              <span className="faq-q">{question}</span>
              <span className="faq-icon" aria-hidden="true" />
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
      <footer className="site-footer">
        <div className="footer-brand">
          <a className="wordmark" href="#">fly</a>
          <p>Ship faster. Scribble less.</p>
        </div>
        {FOOTER_LINKS.map(([heading, links]) => (
          <nav key={heading} aria-label={heading}>
            <h3>{heading}</h3>
            <ul>
              {links.map(([label, href]) => (
                <li key={label}><a href={href}>{label}</a></li>
              ))}
            </ul>
          </nav>
        ))}
        <div className="footer-legal">
          <span>© 2026 fly. Made with a pencil and too much coffee.</span>
        </div>
      </footer>
      <Landscape />
    </main>
  );
}
