/** Dutch notation: 1.234,56 and 02-01-2027. The texts of the app stay in English. */
const LOCALE = "nl-NL";
const TIME_ZONE = "Europe/Amsterdam";

/** € 1.234,50 for normal currencies, 1.234,50 USDC for coins: Intl only knows three-letter codes. */
function formatAmount(value: number, currency: string, decimals: number) {
  // A rounding rest such as -0.000001 would show as "-€0.00".
  if (Math.abs(value) < 0.5 * 10 ** -decimals) value = 0;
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

/** For input fields: all decimals with a decimal comma, no thousands separators, no 2.95e-6 */
export function plainNumber(value: number) {
  return value.toLocaleString(LOCALE, { useGrouping: false, maximumFractionDigits: 20 });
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
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: "short", timeZone: "UTC" }).format(value);
}

export function dateTime(value: Date | null | undefined) {
  if (!value) return "–";
  // 02-01-2027 10:39, without the comma Intl puts after the date.
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: "short", timeStyle: "short", timeZone: TIME_ZONE }).format(value).replace(", ", " ");
}

/** Today as yyyy-mm-dd. Not in UTC: just after midnight, that is still yesterday. */
export function today(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now);
}

/** Whether this is an existing day as yyyy-mm-dd. JavaScript turns 31 February into 3 March without an error. */
export function isDate(text: string) {
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

/** Tailwind text color for a gain or loss */
export function gainColor(value: number | null | undefined) {
  if (value == null || Math.abs(value) < 1e-9) return "text-zinc-500";
  return value > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400";
}
