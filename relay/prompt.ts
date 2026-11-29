import type { Target } from "./schema.ts";
import { PROMPT_START } from "./t3.ts";
import type { Meta } from "./store.ts";

const where = (t: Target) => `\`${t.selector}\` (${t.label})`;

export function describeAnnotation(meta: Meta): string {
  const lines = [`${PROMPT_START} for ${meta.url} (viewport ${meta.viewport.width}x${meta.viewport.height}).`, ""];
  if (meta.shots.length === 1) {
    const [shot] = meta.shots;
    lines.push(`Read the screenshot at ${shot.image}. The red ink is my markup: circles, arrows, strike-throughs and handwritten instructions.`);
    if (shot.target) lines.push(`The ink sits on ${where(shot.target)}. That's a hint for where to look, not a limit.`);
  } else {
    lines.push(
      `I marked ${meta.shots.length} places on the page, so there are ${meta.shots.length} screenshots, top to bottom. The red ink is my markup: circles, arrows, strike-throughs and handwritten instructions. Read all of them; they're one request.`,
    );
    meta.shots.forEach((shot, i) => {
      const on = shot.target ? `; the ink sits on ${where(shot.target)}` : "";
      lines.push(`- Screenshot ${i + 1}: ${shot.image} (page scrolled to y=${Math.round(shot.scrollY)})${on}`);
    });
    lines.push("The element hints are where to look, not a limit.");
  }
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
