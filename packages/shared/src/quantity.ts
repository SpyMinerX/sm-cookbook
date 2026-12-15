const UNICODE_FRACTIONS: Record<string, number> = {
  "¼": 1 / 4,
  "½": 1 / 2,
  "¾": 3 / 4,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅕": 1 / 5,
  "⅖": 2 / 5,
  "⅗": 3 / 5,
  "⅘": 4 / 5,
  "⅙": 1 / 6,
  "⅚": 5 / 6,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
};

/**
 * Parse a human quantity such as "2", "1.5", "1,5", "1/2", "1 1/2", "1½", "½" or a range "2-3"
 * (ranges resolve to their lower bound). Returns null when the text is not a quantity.
 */
export function parseQuantity(input: string): number | null {
  let text = input.trim();
  if (!text) return null;

  // Ranges: take the lower bound ("2-3", "2 – 3", "2 to 3").
  const range = text.split(/\s*(?:-|–|—|\bto\b)\s*/i);
  if (range.length === 2 && range[0] && range[1]) text = range[0];

  // Split a glued unicode fraction from its whole part: "1½" -> "1 ½".
  text = text.replace(/(\d)([¼½¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g, "$1 $2");

  let total = 0;
  const parts = text.split(/\s+/);
  if (parts.length > 2) return null;
  for (const part of parts) {
    const value = parsePart(part);
    if (value === null) return null;
    total += value;
  }
  return total > 0 ? total : null;
}

function parsePart(part: string): number | null {
  if (part in UNICODE_FRACTIONS) return UNICODE_FRACTIONS[part] ?? null;
  const frac = part.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    const den = Number(frac[2]);
    return den === 0 ? null : Number(frac[1]) / den;
  }
  if (/^\d+(?:[.,]\d+)?$/.test(part)) return Number(part.replace(",", "."));
  return null;
}

const DISPLAY_FRACTIONS: Array<[number, string]> = [
  [1 / 8, "⅛"],
  [1 / 4, "¼"],
  [1 / 3, "⅓"],
  [3 / 8, "⅜"],
  [1 / 2, "½"],
  [5 / 8, "⅝"],
  [2 / 3, "⅔"],
  [3 / 4, "¾"],
  [7 / 8, "⅞"],
];

/**
 * Format a quantity for display. Values near a common fraction become "1½"; others are rounded
 * to at most two decimals ("0.15", "12").
 */
export function formatQuantity(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  const whole = Math.floor(value);
  const rest = value - whole;
  if (rest < 0.02) return String(whole);
  if (rest > 0.98) return String(whole + 1);
  // Fractions only read well for small kitchen amounts.
  if (value < 20) {
    for (const [frac, glyph] of DISPLAY_FRACTIONS) {
      if (Math.abs(rest - frac) < 0.02) return whole > 0 ? `${whole}${glyph}` : glyph;
    }
  }
  return String(Math.round(value * 100) / 100);
}

/** Scale an ingredient quantity from the recipe's base servings to the target servings. */
export function scaleQuantity(
  quantity: number | null | undefined,
  baseServings: number | null | undefined,
  targetServings: number,
): number | null {
  if (quantity == null) return null;
  if (!baseServings || baseServings <= 0 || targetServings <= 0) return quantity;
  return (quantity * targetServings) / baseServings;
}

/** Render an ingredient line, e.g. "1½ cup flour, sifted". */
export function formatIngredient(
  ing: { quantity: number | null; unit: string | null; item: string; note: string | null },
  factor = 1,
): string {
  const qty = ing.quantity != null ? formatQuantity(ing.quantity * factor) : "";
  const head = [qty, ing.unit ?? ""].filter(Boolean).join(" ");
  const line = head ? `${head} ${ing.item}` : ing.item;
  return ing.note ? `${line}, ${ing.note}` : line;
}
