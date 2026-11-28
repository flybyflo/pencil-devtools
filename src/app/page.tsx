import { Counter } from "./Counter";

const PLANS = [
  { name: "Starter", price: "$0", features: ["1 project", "Community support", "Basic analytics"] },
  { name: "Pro", price: "$24", features: ["Unlimited projects", "Email support", "Advanced analytics"] },
  { name: "Team", price: "$79", features: ["Everything in Pro", "SSO", "Audit log"] },
];

function Nav() {
  return (
    <nav className="nav">
      <strong>Acme</strong>
      <a href="#pricing">Pricing</a>
      <a href="#faq">FAQ</a>
    </nav>
  );
}

function PricingPlan({ name, price, features }: (typeof PLANS)[number]) {
  return (
    <section className="pricing-plan">
      <div>
        <h2>{name}</h2>
        <div className="price">{price}<small>/mo</small></div>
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
      <Nav />
      <h1>Ship faster with Acme</h1>
      <p className="lede">A demo page to scribble on. Circle things, draw arrows, write notes.</p>
      <div id="pricing" className="pricing">
        {PLANS.map((plan) => (
          <PricingPlan key={plan.name} {...plan} />
        ))}
      </div>
      <Counter />
      <section id="faq" className="faq">
        <h2>FAQ</h2>
        <p><strong>Is there a free plan?</strong> Starter includes one project for free.</p>
        <p><strong>Need unlimited projects?</strong> Pro is $24/month with email support.</p>
        <p><strong>What does Team add?</strong> SSO and an audit log for $79/month.</p>
      </section>
    </main>
  );
}
