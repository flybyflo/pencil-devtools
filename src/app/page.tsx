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

function PricingCard({ name, price, features }: (typeof PLANS)[number]) {
  return (
    <section className="card">
      <h2>{name}</h2>
      <div className="price">{price}<small>/mo</small></div>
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
      <div id="pricing" className="grid">
        {PLANS.map((plan) => (
          <PricingCard key={plan.name} {...plan} />
        ))}
      </div>
      <Counter />
      <section id="faq" className="faq">
        <h2>FAQ</h2>
        {Array.from({ length: 6 }, (_, i) => (
          <p key={i}>
            Question {i + 1}. Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer posuere erat a ante
            venenatis dapibus posuere velit aliquet. Scroll down with a finger to check strokes stay pinned to the page.
          </p>
        ))}
      </section>
    </main>
  );
}
