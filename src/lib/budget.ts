export type Entries = Record<string, number>; // "YYYY-MM-DD" -> amount in USD (base)

export type CurrencyCode = "USD" | "SGD" | "IDR" | "EUR" | "MYR" | "GBP" | "JPY" | "AUD";

export type BudgetState = {
  dailyBudgetUSD: number; // stored in base currency (USD)
  currency: CurrencyCode;
  entries: Entries;
  theme: "light" | "dark";
};

export type Rates = Record<string, number>; // per 1 USD

export const CURRENCIES: {
  code: CurrencyCode;
  label: string;
  symbol: string;
  decimals: number;
}[] = [
  { code: "USD", label: "US Dollar", symbol: "$", decimals: 2 },
  { code: "SGD", label: "Singapore Dollar", symbol: "S$", decimals: 2 },
  { code: "IDR", label: "Indonesian Rupiah", symbol: "Rp", decimals: 0 },
  { code: "EUR", label: "Euro", symbol: "€", decimals: 2 },
  { code: "GBP", label: "British Pound", symbol: "£", decimals: 2 },
  { code: "MYR", label: "Malaysian Ringgit", symbol: "RM", decimals: 2 },
  { code: "JPY", label: "Japanese Yen", symbol: "¥", decimals: 0 },
  { code: "AUD", label: "Australian Dollar", symbol: "A$", decimals: 2 },
];

export const FALLBACK_RATES: Rates = {
  USD: 1,
  SGD: 1.29,
  IDR: 16200,
  EUR: 0.92,
  GBP: 0.78,
  MYR: 4.4,
  JPY: 152,
  AUD: 1.52,
};

const STORAGE_KEY = "meal-budget-v2";
const RATES_KEY = "meal-budget-rates-v1";

export const defaultState: BudgetState = {
  dailyBudgetUSD: 20,
  currency: "USD",
  entries: {},
  theme: "light",
};

export function currencyInfo(code: CurrencyCode) {
  return CURRENCIES.find((c) => c.code === code) ?? CURRENCIES[0]!;
}

/* ---------- dates ---------- */

export function dayKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function monthKeyOf(d = new Date()): string {
  return dayKey(d).slice(0, 7);
}

export function daysInMonthKey(mKey: string): number {
  const [y, m] = mKey.split("-").map(Number);
  return new Date(y!, m!, 0).getDate();
}

export function monthLabelOf(mKey: string): string {
  const [y, m] = mKey.split("-").map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

/* ---------- persistence ---------- */

export function loadState(): BudgetState {
  if (typeof window === "undefined") return defaultState;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<BudgetState>;
    return { ...defaultState, ...parsed, entries: parsed.entries ?? {} };
  } catch {
    return defaultState;
  }
}

export function saveState(state: BudgetState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function loadCachedRates(): { rates: Rates; fetchedAt: number | null } {
  if (typeof window === "undefined") return { rates: FALLBACK_RATES, fetchedAt: null };
  try {
    const raw = window.localStorage.getItem(RATES_KEY);
    if (!raw) return { rates: FALLBACK_RATES, fetchedAt: null };
    const parsed = JSON.parse(raw) as { rates: Rates; fetchedAt: number };
    return { rates: { ...FALLBACK_RATES, ...parsed.rates }, fetchedAt: parsed.fetchedAt };
  } catch {
    return { rates: FALLBACK_RATES, fetchedAt: null };
  }
}

export async function fetchRates(): Promise<{ rates: Rates; fetchedAt: number } | null> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD");
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: string; rates?: Rates };
    if (!json.rates) return null;
    const picked: Rates = { USD: 1 };
    for (const c of CURRENCIES) {
      const r = json.rates[c.code];
      if (typeof r === "number") picked[c.code] = r;
    }
    const payload = { rates: picked, fetchedAt: Date.now() };
    try {
      window.localStorage.setItem(RATES_KEY, JSON.stringify(payload));
    } catch {
      /* ignore */
    }
    return payload;
  } catch {
    return null;
  }
}

/* ---------- conversion + formatting ---------- */

export function rateFor(rates: Rates, code: CurrencyCode): number {
  return rates[code] ?? FALLBACK_RATES[code] ?? 1;
}

export function toDisplay(amountUSD: number, rates: Rates, code: CurrencyCode): number {
  const info = currencyInfo(code);
  const raw = amountUSD * rateFor(rates, code);
  const f = 10 ** info.decimals;
  return Math.round(raw * f) / f;
}

export function toBase(amountDisplay: number, rates: Rates, code: CurrencyCode): number {
  return Math.round((amountDisplay / rateFor(rates, code)) * 1e6) / 1e6;
}

export function formatDisplay(amountUSD: number, rates: Rates, code: CurrencyCode): string {
  const info = currencyInfo(code);
  const value = toDisplay(amountUSD, rates, code);
  return `${info.symbol}${value.toLocaleString("en-US", {
    minimumFractionDigits: info.decimals,
    maximumFractionDigits: info.decimals,
  })}`;
}

export function formatPlain(amountUSD: number, rates: Rates, code: CurrencyCode): string {
  const info = currencyInfo(code);
  return toDisplay(amountUSD, rates, code).toFixed(info.decimals);
}

/* ---------- aggregation ---------- */

export type MonthSummary = {
  monthKey: string;
  label: string;
  spentUSD: number;
  capUSD: number;
  daysLogged: number;
  days: { key: string; amountUSD: number }[];
};

export function monthSummary(
  entries: Entries,
  mKey: string,
  dailyBudgetUSD: number,
): MonthSummary {
  const days = Object.entries(entries)
    .filter(([k, v]) => k.startsWith(mKey) && v > 0)
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([key, amountUSD]) => ({ key, amountUSD }));
  return {
    monthKey: mKey,
    label: monthLabelOf(mKey),
    spentUSD: days.reduce((s, d) => s + d.amountUSD, 0),
    capUSD: dailyBudgetUSD * daysInMonthKey(mKey),
    daysLogged: days.length,
    days,
  };
}

export function allMonthKeys(entries: Entries): string[] {
  const set = new Set<string>([monthKeyOf()]);
  for (const [k, v] of Object.entries(entries)) if (v > 0) set.add(k.slice(0, 7));
  return [...set].sort().reverse();
}

/* ---------- quick-add steps, scaled to the display currency ---------- */

const BASE_STEPS_USD = [0.5, 1, 5, 10];

function niceStep(v: number, decimals: number): number {
  if (v <= 0) return 0;
  const magnitude = 10 ** Math.floor(Math.log10(v));
  const grid = magnitude / 2;
  const rounded = Math.round(v / grid) * grid;
  const f = 10 ** decimals;
  return Math.max(1 / f, Math.round(rounded * f) / f);
}

export function quickSteps(rates: Rates, code: CurrencyCode): number[] {
  const { decimals } = currencyInfo(code);
  const out: number[] = [];
  for (const usd of BASE_STEPS_USD) {
    const v = niceStep(usd * rateFor(rates, code), decimals);
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

/* ---------- catch-up (overspend recovery) ---------- */

export type CatchUp = {
  overspendUSD: number; // total amount over the daily cap so far this month
  overDays: number; // how many days this month exceeded the daily cap
  daysLeft: number; // days remaining in the month after today
  perDayUSD: number; // extra to save each remaining day
  adjustedDailyUSD: number; // daily cap after subtracting the per-day saving
};

export function catchUp(
  entries: Entries,
  dailyBudgetUSD: number,
  now = new Date(),
): CatchUp {
  const mKey = monthKeyOf(now);
  const today = dayKey(now);
  let overspendUSD = 0;
  let overDays = 0;
  for (const [k, v] of Object.entries(entries)) {
    if (!k.startsWith(mKey) || k > today) continue;
    const diff = v - dailyBudgetUSD;
    if (diff > 0) {
      overspendUSD += diff;
      overDays += 1;
    }
  }
  const daysLeft = Math.max(0, daysInMonthKey(mKey) - now.getDate());
  const perDayUSD = daysLeft > 0 ? overspendUSD / daysLeft : 0;
  return {
    overspendUSD: Math.round(overspendUSD * 1e6) / 1e6,
    overDays,
    daysLeft,
    perDayUSD: Math.round(perDayUSD * 1e6) / 1e6,
    adjustedDailyUSD: Math.max(0, dailyBudgetUSD - perDayUSD),
  };
}
