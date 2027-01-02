/**
 * Reads a number typed the Dutch way (10,5 and 1.234,56) or pasted from an exchange (10.5 and 1,234.56).
 * A lone comma is always a decimal comma, so 1,234 is 1.234. Returns "ambiguous" for input like 1.234,
 * which in Dutch means 1234 but from an exchange 1.234, and NaN if it is not a number.
 */
export function parseNumber(input: string): number | "ambiguous" {
  const text = input.trim();
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(text)) return "ambiguous";
  if (/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text)) return Number(text); // 1234.56
  if (/^\d*,\d+$/.test(text)) return Number(text.replace(",", ".")); // 1234,56
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) return Number(text.replaceAll(",", "")); // 1,234.56
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) return Number(text.replaceAll(".", "").replace(",", ".")); // 1.234,56
  return NaN;
}
