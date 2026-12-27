const LOCALE = "en-GB";

/** €1,234.50 for normal currencies, 1,234.50 USDC for coins: Intl only knows three-letter codes. */
function formatAmount(value: number, currency: string, decimals: number) {
  const digits = { minimumFractionDigits: 2, maximumFractionDigits: decimals };
  if (currency.length !== 3) return `${new Intl.NumberFormat(LOCALE, digits).format(value)} ${currency}`;
  return new Intl.NumberFormat(LOCALE, { style: "currency", currency, ...digits }).format(value);
}

export function money(value: number | null | undefined, currency: string) {
  if (value == null) return "–";
  return formatAmount(value, currency, 2);
}

/** Price per unit. Prices below 1 get more decimals, some coins cost less than a cent. */
export function price(value: number | null | undefined, currency: string) {
  if (value == null) return "–";
  const size = Math.abs(value);
  const decimals = size > 0 && size < 1 ? Math.min(Math.ceil(-Math.log10(size)) + 3, 14) : 2;
  return formatAmount(value, currency, decimals);
}

/** For input fields: all decimals, no thousands separators, no 2.95e-6 */
export function plainNumber(value: number) {
  return value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 });
}

export function number(value: number | null | undefined, maxDecimals = 8) {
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
