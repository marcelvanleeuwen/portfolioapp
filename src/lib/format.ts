const LOCALE = "nl-NL";

export function money(value: number | null | undefined, currency: string) {
  if (value == null) return "–";
  return new Intl.NumberFormat(LOCALE, { style: "currency", currency }).format(value);
}

export function number(value: number | null | undefined, maxDecimals = 6) {
  if (value == null) return "–";
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: maxDecimals }).format(value);
}

export function percent(value: number | null | undefined) {
  if (value == null) return "–";
  return new Intl.NumberFormat(LOCALE, {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: "exceptZero",
  }).format(value);
}

export function date(value: Date | null | undefined) {
  if (!value) return "–";
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium", timeZone: "UTC" }).format(value);
}

export function dateTime(value: Date | null | undefined) {
  if (!value) return "–";
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Amsterdam" }).format(value);
}

/** Tailwind text color for a gain or loss */
export function gainColor(value: number | null | undefined) {
  if (value == null || Math.abs(value) < 1e-9) return "text-zinc-500";
  return value > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400";
}
