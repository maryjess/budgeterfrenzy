import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Minus, Plus, Settings2 } from "lucide-react";
import {
  defaultState,
  formatMoney,
  loadState,
  monthLabel,
  monthTotal,
  monthDaysLogged,
  daysInMonth,
  saveState,
  todayKey,
  type BudgetState,
} from "@/lib/budget";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Meal Budget — Daily Food Spending Counter" },
      {
        name: "description",
        content:
          "Tap to log what you spend on meals each day. Stay under your daily limit and see your month add up at a glance.",
      },
      { property: "og:title", content: "Meal Budget — Daily Food Spending Counter" },
      {
        property: "og:description",
        content:
          "A simple counter for daily meal spending, with an automatic monthly total against your budget.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const STEPS = [1, 5, 10];

function Index() {
  const [state, setState] = useState<BudgetState>(defaultState);
  const [ready, setReady] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    setState(loadState());
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) saveState(state);
  }, [state, ready]);

  const key = todayKey();
  const today = state.entries[key] ?? 0;
  const { dailyBudget, currency } = state;
  const over = today > dailyBudget;

  const monthly = useMemo(() => {
    const spent = monthTotal(state.entries);
    const cap = dailyBudget * daysInMonth();
    return {
      spent,
      cap,
      pct: cap > 0 ? Math.min(100, (spent / cap) * 100) : 0,
      overMonth: spent > cap,
      logged: monthDaysLogged(state.entries),
    };
  }, [state.entries, dailyBudget]);

  const bump = (delta: number) =>
    setState((s) => ({
      ...s,
      entries: { ...s.entries, [key]: Math.max(0, Math.round(((s.entries[key] ?? 0) + delta) * 100) / 100) },
    }));

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col px-6 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Today</p>
          <h1 className="text-lg font-semibold">
            {new Date().toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "short" })}
          </h1>
        </div>
        <button
          aria-label="Settings"
          onClick={() => setShowSettings((v) => !v)}
          className="counter-tap size-10"
        >
          <Settings2 className="size-4" />
        </button>
      </header>

      {showSettings && (
        <section className="mt-5 rounded-3xl border border-border bg-card p-5">
          <label className="block text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Daily meal budget
          </label>
          <div className="mt-2 flex items-center gap-3">
            <input
              value={state.currency}
              onChange={(e) => setState((s) => ({ ...s, currency: e.target.value.slice(0, 3) }))}
              className="w-14 rounded-xl border border-input bg-background px-3 py-2 text-center text-base outline-none focus:border-ring"
              aria-label="Currency symbol"
            />
            <input
              type="number"
              inputMode="decimal"
              min={0}
              value={state.dailyBudget}
              onChange={(e) =>
                setState((s) => ({ ...s, dailyBudget: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="tnum w-full rounded-xl border border-input bg-background px-3 py-2 text-base outline-none focus:border-ring"
              aria-label="Daily budget amount"
            />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Monthly budget is your daily limit × {daysInMonth()} days = {formatMoney(currency, monthly.cap)}.
          </p>
        </section>
      )}

      {/* Counter */}
      <section
        className={`mt-6 flex flex-col items-center rounded-[2rem] border px-6 py-9 transition-colors duration-300 ${
          over ? "border-over bg-over-soft" : "border-border bg-card"
        }`}
      >
        <p
          className={`text-xs uppercase tracking-[0.18em] ${over ? "text-over" : "text-muted-foreground"}`}
        >
          {over ? `Over by ${formatMoney(currency, today - dailyBudget)}` : "Spent on meals"}
        </p>
        <p
          className={`tnum mt-3 text-6xl font-semibold leading-none transition-colors duration-300 ${
            over ? "text-over" : "text-foreground"
          }`}
        >
          {formatMoney(currency, today)}
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          of {formatMoney(currency, dailyBudget)} daily
        </p>

        <div className="mt-7 flex w-full items-center justify-center gap-6">
          <button aria-label="Remove 1" onClick={() => bump(-1)} className="counter-tap size-14">
            <Minus className="size-6" />
          </button>
          <button
            aria-label="Add 1"
            onClick={() => bump(1)}
            className={`counter-tap size-20 border-transparent text-primary-foreground ${
              over ? "bg-over" : "bg-primary"
            }`}
          >
            <Plus className="size-8" />
          </button>
        </div>

        <div className="mt-6 flex gap-2">
          {STEPS.map((s) => (
            <button
              key={s}
              onClick={() => bump(s)}
              className="rounded-full border border-border bg-background px-4 py-2 text-sm tnum transition-transform active:scale-95"
            >
              +{formatMoney(currency, s)}
            </button>
          ))}
          <button
            onClick={() => setState((st) => ({ ...st, entries: { ...st.entries, [key]: 0 } }))}
            className="rounded-full px-3 py-2 text-sm text-muted-foreground"
          >
            Reset
          </button>
        </div>
      </section>

      {/* Month */}
      <section className="mt-5 rounded-3xl border border-border bg-card p-5">
        <div className="flex items-baseline justify-between">
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
            {monthLabel()}
          </p>
          <p className="text-xs text-muted-foreground">{monthly.logged} days logged</p>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <p
            className={`tnum text-3xl font-semibold ${monthly.overMonth ? "text-over" : "text-foreground"}`}
          >
            {formatMoney(currency, monthly.spent)}
          </p>
          <p className="text-sm text-muted-foreground">/ {formatMoney(currency, monthly.cap)}</p>
        </div>
        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              monthly.overMonth ? "bg-over" : "bg-under"
            }`}
            style={{ width: `${monthly.pct}%` }}
          />
        </div>
        <p className={`mt-3 text-sm ${monthly.overMonth ? "text-over" : "text-muted-foreground"}`}>
          {monthly.overMonth
            ? `Over the monthly budget by ${formatMoney(currency, monthly.spent - monthly.cap)}`
            : `${formatMoney(currency, monthly.cap - monthly.spent)} left this month`}
        </p>
      </section>
    </main>
  );
}
