"use client";

import { useEffect } from "react";
import { mountPencil } from "./core";

export function PencilDevTools({ endpoint = "/api/pencil" }: { endpoint?: string }) {
  useEffect(() => mountPencil({ endpoint }), [endpoint]);
  return null;
}
