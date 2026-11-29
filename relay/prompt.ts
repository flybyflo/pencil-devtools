import type { Target } from "./schema.ts";
import { PROMPT_START } from "./t3.ts";
import type { Meta } from "./store.ts";

const where = (t: Target) => `\`${t.selector}\` (${t.label})`;

export function describeAnnotation(imagePath: string, meta: Meta): string {
  const lines = [
    `${PROMPT_START} for ${meta.url} (viewport ${meta.viewport.width}x${meta.viewport.height}).`,
    "",
    `Read the screenshot at ${imagePath}. The red ink is my markup: circles, arrows, strike-throughs and handwritten instructions.`,
  ];
  if (meta.target) lines.push(`The ink sits on ${where(meta.target)}. That's a hint for where to look, not a limit.`);
  if (meta.references.length > 0) {
    lines.push(
      "",
      "Reference screenshots from other sites. In the page screenshot each one floats over the page as a purple-framed sticker labelled REF n; my ink and arrows show where it applies.",
    );
    meta.references.forEach((ref, i) => {
      const applies = ref.target ? `, an arrow from it points at ${where(ref.target)}` : "";
      lines.push(`- REF ${i + 1}: ${ref.image} from ${ref.sourceUrl}${applies}. Computed styles of the snipped elements: ${ref.styles}`);
    });
    lines.push("Restyle each target to match its reference's visual style: layout, spacing, typography, shapes, shadows. Keep our content and wording unless the ink says otherwise.");
  }
  return lines.join("\n");
}
