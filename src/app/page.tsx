const euros = (amount: number) => `${amount} €`;

type Metric = {
  label: string;
  meta: string;
  value: string;
  unit: string;
  delta: string;
  note: string;
  chart: "area" | "bars";
  color: string;
  series: number[];
  ticks: string[];
};

type Plan = { name: string; monthly: number; blurb: string; features: string[]; metric: Metric };

const PLANS: Plan[] = [
  {
    name: "Starter",
    monthly: 30,
    blurb: "For solo builders",
    features: ["1 project", "Community support", "Basic analytics"],
    metric: {
      label: "Deploys",
      meta: "Today",
      value: "12",
      unit: "/day",
      delta: "↑ 3",
      note: "Peak 4 at 13:05",
      chart: "area",
      color: "#f5a524",
      series: [0, 0, 1, 1, 3, 5, 7, 9, 10, 11, 12, 12],
      ticks: ["06", "12", "18", "24"],
    },
  },
  {
    name: "Business",
    monthly: 50,
    blurb: "For teams that ship daily",
    features: ["Unlimited projects", "SSO", "Audit log"],
    metric: {
      label: "Ship rate",
      meta: "7 days · %",
      value: "94",
      unit: "%",
      delta: "↑ 6 pts",
      note: "6 of 7 days on target",
      chart: "bars",
      color: "#a78bfa",
      series: [62, 71, 58, 88, 91, 84, 94],
      ticks: ["M", "T", "W", "T", "F", "S", "S"],
    },
  },
];

const FAQS = [
  ["Is there a free plan?", "No. Starter is 30 €/month and includes 1 project."],
  ["What does Business add?", "Unlimited projects, SSO and an audit log for 50 €/month."],
  ["Can I switch plans later?", "Yes. Upgrade or downgrade any time; we prorate the difference."],
  ["How fast is fly, really?", "Fast enough that this FAQ was rewritten from a pencil scribble."],
] as const;

const FOOTER_LINKS = [
  ["Product", [["Pricing", "#pricing"], ["FAQ", "#faq"], ["Changelog", "#"], ["Integrations", "#"]]],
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

const ROUTE = "M141 714 C260 660 400 590 500 515 S700 330 800 235 S900 90 940 20 L990 -50";

function PlaneRoute() {
  return (
    <svg className="plane-route" viewBox="0 0 960 760" preserveAspectRatio="none" aria-hidden="true">
      <g>
        <path className="aircraft" d="M14 0C14-1.2 12-2 9-2L3-2-4-13H-7L-3-2-10-1.6-13-6H-15.5L-14-1V1L-15.5 6H-13L-10 1.6-3 2-7 13H-4L3 2H9C12 2 14 1.2 14 0Z" />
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
      <path className="sky-plane" d="M452 132l-26 5l9 6l-2 10l7-7l9 4z" />
      <g className="sky-birds">
        <path d="M120 96q6-6 12 0q6-6 12 0" />
        <path d="M150 74q4-4 8 0q4-4 8 0" />
        <path d="M96 122q3-3 6 0q3-3 6 0" />
      </g>
    </svg>
  );
}

const CHART_W = 160;
const CHART_H = 58;
const PLOT_H = 44;

function MetricChart({ id, metric }: { id: string; metric: Metric }) {
  const { series, color, chart, ticks } = metric;
  const max = Math.max(...series);
  const y = (v: number) => PLOT_H - (v / max) * (PLOT_H - 6);
  if (chart === "bars") {
    const step = CHART_W / series.length;
    const target = y(max * 0.85);
    return (
      <svg className="metric-chart" viewBox={`0 0 ${CHART_W} ${CHART_H}`} aria-hidden="true">
        <line x1="0" x2={CHART_W} y1={target} y2={target} className="metric-guide" />
        {series.map((v, i) => (
          <rect
            key={`${i}-${v}`}
            x={i * step + step * 0.25}
            y={y(v)}
            width={step * 0.5}
            height={PLOT_H - y(v)}
            rx="1.5"
            fill={color}
            opacity={i === series.length - 1 ? 1 : 0.55}
          />
        ))}
        {ticks.map((t, i) => (
          <text key={`${i}-${t}`} x={i * step + step / 2} y={CHART_H - 2} className="metric-tick">{t}</text>
        ))}
      </svg>
    );
  }
  const step = CHART_W / (series.length - 1);
  const points = series.map((v, i) => `${(i * step).toFixed(1)},${y(v).toFixed(1)}`);
  const last = points[points.length - 1].split(",");
  return (
    <svg className="metric-chart" viewBox={`0 0 ${CHART_W} ${CHART_H}`} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.55" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" x2={CHART_W} y1={PLOT_H} y2={PLOT_H} className="metric-guide" />
      <path d={`M0,${PLOT_H} L${points.join(" L")} L${CHART_W},${PLOT_H} Z`} fill={`url(#${id})`} />
      <path d={`M${points.join(" L")}`} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="3" fill="#fff" stroke={color} strokeWidth="1.5" />
      {ticks.map((t, i) => (
        <text key={t} x={((i + 1) / ticks.length) * CHART_W - 6} y={CHART_H - 2} className="metric-tick">{t}</text>
      ))}
    </svg>
  );
}

function MetricCard({ id, metric }: { id: string; metric: Metric }) {
  return (
    <div className="metric">
      <div className="metric-head">
        <span><span className="metric-dot" style={{ background: metric.color }} />{metric.label}</span>
        <span>{metric.meta}</span>
      </div>
      <div className="metric-body">
        <div>
          <div className="metric-value">
            {metric.value}<small>{metric.unit}</small>
            <span className="metric-delta">{metric.delta}</span>
          </div>
          <div className="metric-note">{metric.note}</div>
        </div>
        <MetricChart id={id} metric={metric} />
      </div>
    </div>
  );
}

const RINGS = Array.from({ length: 15 }, (_, i) => ({
  rx: 34 + i * 64,
  width: 5 + (i % 3) * 3.5,
  dash: `${5 + (i % 4) * 4} ${3 + (i % 3) * 3}`,
}));

function HeroSwirl() {
  return (
    <svg className="hero-swirl" viewBox="0 0 1000 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <clipPath id="swirl-ground">
          <path d="M0 78Q500 6 1000 78V260H0Z" />
        </clipPath>
        <filter id="swirl-brush" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="3" />
          <feDisplacementMap in="SourceGraphic" scale="7" />
        </filter>
      </defs>
      <path d="M0 78Q500 6 1000 78V260H0Z" fill="#f3e9d2" />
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
      <g className="swirl-figure">
        <ellipse cx="500" cy="192" rx="9" ry="2.5" opacity="0.25" />
        <circle cx="500" cy="164" r="4" />
        <path d="M495.5 170h9l-1.2 12h-2.3l-0.5 9h-1l-0.5-9h-2.3z" />
      </g>
    </svg>
  );
}

function PricingPlan({ name, monthly, blurb, features, metric }: Plan) {
  return (
    <section className="pricing-plan">
      <div>
        <h2>{name}</h2>
        <div className="price">{euros(monthly)}<small>/mo</small></div>
        <p className="plan-blurb">{blurb}</p>
      </div>
      <MetricCard id={`metric-${name}`} metric={metric} />
      <ul>
        {features.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <button>Choose {name}</button>
    </section>
  );
}

export default function Home() {
  return (
    <main>
      <PlaneRoute />
      <header className="topbar">
        <a className="wordmark" href="#">fly</a>
        <nav aria-label="Main">
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="topbar-actions">
          <a className="btn btn-light" href="#pricing">Sign up</a>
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

      <div id="pricing" className="pricing">
        {PLANS.map((plan) => (
          <PricingPlan key={plan.name} {...plan} />
        ))}
      </div>
      <section id="faq" className="faq">
        <h2>FAQ</h2>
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
