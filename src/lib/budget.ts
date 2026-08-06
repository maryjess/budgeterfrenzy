export type Entries = Record<string, number>; // "YYYY-MM-DD" -> amount spent

export type BudgetState = {
  dailyBudget: number;
  currency: string;
  entries: Entries;
};

const STORAGE_KEY = "meal-budget-v1";

export const defaultState: BudgetState = {
  dailyBudget: 20,
  currency: "$",
  entries: {},
};

export function todayKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function monthKey(d = new Date()): string {
  return todayKey(d).slice(0, 7);
}

export function daysInMonth(d = new Date()): number {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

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

export function monthTotal(entries: Entries, mKey = monthKey()): number {
  return Object.entries(entries)
    .filter(([k]) => k.startsWith(mKey))
    .reduce((sum, [, v]) => sum + v, 0);
}

export function monthDaysLogged(entries: Entries, mKey = monthKey()): number {
  return Object.entries(entries).filter(([k, v]) => k.startsWith(mKey) && v > 0).length;
}

export function formatMoney(currency: string, value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const str = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  return `${currency}${str}`;
}

export function monthLabel(d = new Date()): string {
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}
