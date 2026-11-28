"use client";

import { useState } from "react";

export function Counter() {
  const [count, setCount] = useState(0);
  return (
    <div className="counter">
      <button onClick={() => setCount((c) => c + 1)}>Clicked {count} times</button>
      <span>Finger taps should still hit this button while annotating.</span>
    </div>
  );
}
