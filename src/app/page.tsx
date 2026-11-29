const euros = (amount: number) => `${amount} €`;

const PLANS = [
  { name: "Starter", monthly: 30, blurb: "For solo builders", features: ["1 project", "Community support", "Basic analytics"] },
  { name: "Business", monthly: 50, blurb: "For teams that ship daily", features: ["Unlimited projects", "SSO", "Audit log"] },
];

const FAQS = [
  ["Is there a free plan?", "No. Starter is 30 €/month and includes 1 project."],
  ["What does Business add?", "Unlimited projects, SSO and an audit log for 50 €/month."],
  ["Can I switch plans later?", "Yes. Upgrade or downgrade any time; we prorate the difference."],
  ["How fast is fly, really?", "Fast enough that this FAQ was rewritten from a pencil scribble."],
] as const;

const FOOTER_LINKS = [
  ["Product", [["Pricing", "#pricing"], ["FAQ", "#faq"], ["Changelog", "#"], ["Integrations", "#"]]],
  ["Company", [["About", "#"], ["Blog", "#"], ["Careers", "#"], ["Customers", "#"]]],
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

function PricingPlan({ name, monthly, blurb, features }: (typeof PLANS)[number]) {
  return (
    <section className="pricing-plan">
      <div>
        <h2>{name}</h2>
        <div className="price">{euros(monthly)}<small>/mo</small></div>
        <p className="plan-blurb">{blurb}</p>
      </div>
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
        <h1>
          Ship faster with <span className="brand">fly</span>
          <span className="hero-sub">Scribble it, see it shipped.</span>
        </h1>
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
