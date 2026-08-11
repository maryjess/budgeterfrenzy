import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Minus,
  Plus,
  Settings2,
  Moon,
  Sun,
  Download,
  ChevronDown,
  Check,
  LogOut,
  Cloud,
} from "lucide-react";
import {
  CURRENCIES,
  allMonthKeys,
  catchUp,
  currencyInfo,
  dayKey,
  daysInMonthKey,
  defaultState,
  fetchRates,
  formatDisplay,
  loadCachedRates,
  loadState,
  monthKeyOf,
  monthSummary,
  quickSteps,

  saveState,
  toBase,
  toDisplay,
  FALLBACK_RATES,
  type BudgetState,
  type CurrencyCode,
  type Rates,
} from "@/lib/budget";
import { exportData, type ExportFormat } from "@/lib/exporters";
import { useAuth } from "@/hooks/use-auth";
import { fetchCloudState, mergeStates, pushCloudState } from "@/lib/cloud-sync";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Meal Budget — Daily Food Spending Counter" },
      {
        name: "description",
        content:
          "Log meal spending to the cent, switch between USD, SGD and IDR at live rates, sign in with Google to sync, and export to CSV, XLSX, PDF or JSON.",
      },
      { property: "og:title", content: "Meal Budget — Daily Food Spending Counter" },
      {
        property: "og:description",
        content:
          "A simple counter for daily meal spending with monthly budgets, multi-currency support, Google sign-in sync, history and exports.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});


const EXPORTS: { id: ExportFormat; label: string }[] = [
  { id: "csv", label: "CSV" },
  { id: "xlsx", label: "XLSX" },
  { id: "pdf", label: "PDF" },
  { id: "json", label: "JSON" },
];

function Index() {
  const [state, setState] = useState<BudgetState>(defaultState);
  const [ready, setReady] = useState(false);
  const [rates, setRates] = useState<Rates>(FALLBACK_RATES);
  const [ratesAt, setRatesAt] = useState<number | null>(null);
  const [panel, setPanel] = useState<"none" | "settings" | "history">("none");
  const [custom, setCustom] = useState("");
  const [budgetDraft, setBudgetDraft] = useState("");
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [menu, setMenu] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const { user, profile, signInWithGoogle, signOut } = useAuth();
  const syncedFor = useRef<string | null>(null);

  useEffect(() => {
    const s = loadState();
    setState(s);
    const cached = loadCachedRates();
    setRates(cached.rates);
    setRatesAt(cached.fetchedAt);
    setReady(true);
    fetchRates().then((r) => {
      if (r) {
        setRates(r.rates);
        setRatesAt(r.fetchedAt);
      }
    });
  }, []);

  useEffect(() => {
    if (ready) saveState(state);
  }, [state, ready]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", state.theme === "dark");
  }, [state.theme]);

  // Pull cloud data once per signed-in user, merging anything logged offline.
  useEffect(() => {
    if (!ready || !user) {
      if (!user) syncedFor.current = null;
      return;
    }
    if (syncedFor.current === user.id) return;
    syncedFor.current = user.id;
    let alive = true;
    (async () => {
      const cloud = await fetchCloudState(user.id);
      if (!alive) return;
      if (cloud) {
        const merged = mergeStates(cloud, loadState());
        setState(merged);
        await pushCloudState(user.id, merged);
      } else {
        await pushCloudState(user.id, loadState());
      }
    })();
    return () => {
      alive = false;
    };
  }, [ready, user]);

  // Push local changes up (debounced) while signed in.
  useEffect(() => {
    if (!ready || !user || syncedFor.current !== user.id) return;
    const t = setTimeout(() => {
      void pushCloudState(user.id, state);
    }, 800);
    return () => clearTimeout(t);
  }, [state, ready, user]);

  const key = dayKey();
  const todayUSD = state.entries[key] ?? 0;
  const code = state.currency;
  const info = currencyInfo(code);
  const over = todayUSD > state.dailyBudgetUSD;
  const money = (usd: number) => formatDisplay(usd, rates, code);
  const steps = useMemo(() => quickSteps(rates, code), [rates, code]);
  const mainStep = steps[1] ?? steps[0] ?? 1;

  const monthKeys = useMemo(() => allMonthKeys(state.entries), [state.entries]);
  const current = useMemo(
    () => monthSummary(state.entries, monthKeyOf(), state.dailyBudgetUSD),
    [state.entries, state.dailyBudgetUSD],
  );
  const pct = current.capUSD > 0 ? Math.min(100, (current.spentUSD / current.capUSD) * 100) : 0;
  const monthOver = current.spentUSD > current.capUSD;
  const recovery = useMemo(
    () => catchUp(state.entries, state.dailyBudgetUSD),
    [state.entries, state.dailyBudgetUSD],
  );
  const todayHeadroomUSD = recovery.adjustedDailyUSD - todayUSD;
  const onTrackToday = todayHeadroomUSD >= 0;


  const addDisplay = (deltaDisplay: number) =>
    setState((s) => {
      const nextDisplay = toDisplay(s.entries[key] ?? 0, rates, code) + deltaDisplay;
      const clamped = Math.max(0, Number(nextDisplay.toFixed(info.decimals)));
      return { ...s, entries: { ...s.entries, [key]: toBase(clamped, rates, code) } };
    });

  const applyCustom = () => {
    const v = parseFloat(custom.replace(",", "."));
    if (!Number.isNaN(v) && v !== 0) addDisplay(v);
    setCustom("");
  };

  const openSettings = () => {
    setBudgetDraft(toDisplay(state.dailyBudgetUSD, rates, code).toFixed(info.decimals));
    setPanel((p) => (p === "settings" ? "none" : "settings"));
  };

  const commitBudget = (raw: string) => {
    setBudgetDraft(raw);
    const v = parseFloat(raw.replace(",", "."));
    if (!Number.isNaN(v) && v >= 0)
      setState((s) => ({ ...s, dailyBudgetUSD: toBase(v, rates, code) }));
  };

  const changeCurrency = (next: CurrencyCode) => {
    setState((s) => ({ ...s, currency: next }));
    setBudgetDraft("");
  };

  const runExport = async (format: ExportFormat) => {
    setBusy(format);
    try {
      await exportData(format, state, rates, monthKeys);
    } finally {
      setBusy(null);
    }
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  const initial = (profile?.display_name ?? user?.email ?? "?").charAt(0).toUpperCase();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col px-5 pb-12 pt-[max(1.25rem,env(safe-area-inset-top))] lg:max-w-5xl lg:px-8 lg:pb-16 lg:pt-10">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-[0.7rem] uppercase tracking-[0.18em] text-muted-foreground">Today</p>
          <h1 className="text-lg font-semibold lg:text-2xl">
            {new Date().toLocaleDateString("en-US", {
              weekday: "long",
              day: "numeric",
              month: "short",
            })}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {user ? (
            <div className="relative">
              <button
                onClick={() => setMenu((m) => !m)}
                aria-label="Account"
                className="flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-1 pr-3 transition-transform active:scale-95"
              >
                {profile?.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.display_name ?? "Profile photo"}
                    className="size-8 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="flex size-8 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                    {initial}
                  </span>
                )}
                <span className="hidden max-w-[9rem] truncate text-sm sm:inline">
                  {profile?.display_name ?? user.email}
                </span>
              </button>
              {menu && (
                <div className="absolute right-0 z-20 mt-2 w-56 rounded-2xl border border-border bg-popover p-3 shadow-lg">
                  <p className="truncate text-sm font-medium">{profile?.display_name}</p>
                  <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Cloud className="size-3.5" /> Synced to your account
                  </p>
                  <button
                    onClick={async () => {
                      setMenu(false);
                      await signOut();
                    }}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-background py-2 text-sm"
                  >
                    <LogOut className="size-3.5" /> Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={handleSignIn}
              disabled={signingIn}
              className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-sm transition-transform active:scale-95 disabled:opacity-60"
            >
              <GoogleMark />
              <span className="hidden sm:inline">
                {signingIn ? "Signing in…" : "Sign in with Google"}
              </span>
              <span className="sm:hidden">{signingIn ? "…" : "Sign in"}</span>
            </button>
          )}
          <button
            aria-label="Toggle dark mode"
            onClick={() =>
              setState((s) => ({ ...s, theme: s.theme === "dark" ? "light" : "dark" }))
            }
            className="counter-tap size-10"
          >
            {state.theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <button aria-label="Settings" onClick={openSettings} className="counter-tap size-10">
            <Settings2 className="size-4" />
          </button>
        </div>
      </header>

      <div className="mt-5 flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
        <div className="flex flex-col gap-4">
          {/* Counter */}
          <section
            className={`flex flex-col items-center rounded-[2rem] border px-5 py-8 transition-colors duration-300 lg:py-12 ${
              over ? "border-over bg-over-soft" : "border-border bg-card"
            }`}
          >
            <p
              className={`text-[0.7rem] uppercase tracking-[0.18em] ${
                over ? "text-over" : "text-muted-foreground"
              }`}
            >
              {over ? `Over by ${money(todayUSD - state.dailyBudgetUSD)}` : "Spent on meals"}
            </p>
            <p
              className={`tnum mt-3 text-[3.25rem] font-semibold leading-none transition-colors duration-300 lg:text-6xl ${
                over ? "text-over" : "text-foreground"
              }`}
            >
              {money(todayUSD)}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              of {money(state.dailyBudgetUSD)} daily
            </p>

            {recovery.overspendUSD > 0 && (
              <div className="mt-5 w-full rounded-2xl border border-over/40 bg-over-soft px-4 py-3 text-left">
                <p className="text-[0.7rem] uppercase tracking-[0.18em] text-over">
                  Catch-up plan
                </p>
                <p className="mt-2 text-sm text-foreground">
                  Overspent{" "}
                  <span className="tnum font-semibold text-over">
                    {money(recovery.overspendUSD)}
                  </span>{" "}
                  across {recovery.overDays} {recovery.overDays === 1 ? "day" : "days"} this month
                  — that much needs to be saved over the rest of the month.
                </p>
                {recovery.daysLeft > 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Save{" "}
                    <span className="tnum font-semibold text-foreground">
                      {money(recovery.perDayUSD)}
                    </span>{" "}
                    per day for the {recovery.daysLeft} remaining{" "}
                    {recovery.daysLeft === 1 ? "day" : "days"} — spend at most{" "}
                    <span className="tnum font-semibold text-foreground">
                      {money(recovery.adjustedDailyUSD)}
                    </span>{" "}
                    a day.
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">
                    No days left this month to recover it.
                  </p>
                )}
                <p
                  className={`mt-3 border-t border-over/20 pt-2 text-sm font-medium ${
                    onTrackToday ? "text-foreground" : "text-over"
                  }`}
                >
                  {onTrackToday
                    ? `On track today — ${money(todayHeadroomUSD)} left of your ${money(
                        recovery.adjustedDailyUSD,
                      )} catch-up allowance.`
                    : `Off track today — ${money(-todayHeadroomUSD)} above your ${money(
                        recovery.adjustedDailyUSD,
                      )} catch-up allowance.`}
                </p>
              </div>
            )}



            <div className="mt-6 flex w-full items-center justify-center gap-6">
              <button
                aria-label="Subtract one step"
                onClick={() => addDisplay(-mainStep)}
                className="counter-tap size-14"
              >
                <Minus className="size-6" />
              </button>
              <button
                aria-label="Add one step"
                onClick={() => addDisplay(mainStep)}
                className={`counter-tap size-20 border-transparent text-primary-foreground ${
                  over ? "bg-over" : "bg-primary"
                }`}
              >
                <Plus className="size-8" />
              </button>
            </div>

            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {steps.map((s) => (
                <button
                  key={s}
                  onClick={() => addDisplay(s)}
                  className="tnum rounded-full border border-border bg-background px-3.5 py-1.5 text-sm transition-transform active:scale-95 hover:border-ring"
                >
                  +{info.symbol}
                  {s.toLocaleString("en-US", {
                    minimumFractionDigits: info.decimals,
                    maximumFractionDigits: info.decimals,
                  })}
                </button>
              ))}
            </div>

            <div className="mt-5 flex w-full items-center gap-2">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                  {info.symbol}
                </span>
                <input
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && applyCustom()}
                  inputMode="decimal"
                  placeholder={info.decimals === 0 ? "12500" : "55.55"}
                  aria-label="Exact amount"
                  className="tnum w-full rounded-full border border-input bg-background py-2.5 pl-9 pr-3 text-sm outline-none focus:border-ring"
                />
              </div>
              <button
                onClick={applyCustom}
                className="rounded-full bg-secondary px-4 py-2.5 text-sm font-medium text-secondary-foreground transition-transform active:scale-95"
              >
                Add
              </button>
              <button
                onClick={() => setState((s) => ({ ...s, entries: { ...s.entries, [key]: 0 } }))}
                className="rounded-full px-2 py-2.5 text-sm text-muted-foreground"
              >
                Reset
              </button>
            </div>
          </section>

          {/* Settings */}
          {panel === "settings" && (
            <section className="rounded-3xl border border-border bg-card p-5">
              <label className="block text-[0.7rem] uppercase tracking-[0.14em] text-muted-foreground">
                Daily meal budget ({code})
              </label>
              <div className="relative mt-2">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                  {info.symbol}
                </span>
                <input
                  value={
                    budgetDraft ||
                    toDisplay(state.dailyBudgetUSD, rates, code).toFixed(info.decimals)
                  }
                  onChange={(e) => commitBudget(e.target.value)}
                  inputMode="decimal"
                  aria-label="Daily budget amount"
                  className="tnum w-full rounded-xl border border-input bg-background py-2.5 pl-9 pr-3 text-base outline-none focus:border-ring"
                />
              </div>

              <p className="mt-5 text-[0.7rem] uppercase tracking-[0.14em] text-muted-foreground">
                Currency
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {CURRENCIES.slice(0, 3).map((c) => (
                  <button
                    key={c.code}
                    onClick={() => changeCurrency(c.code)}
                    className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-sm transition-colors ${
                      code === c.code
                        ? "border-primary bg-accent text-accent-foreground"
                        : "border-border bg-background text-foreground"
                    }`}
                  >
                    {code === c.code && <Check className="size-3.5" />}
                    {c.code}
                  </button>
                ))}
              </div>
              <div className="relative mt-2">
                <select
                  value={code}
                  onChange={(e) => changeCurrency(e.target.value as CurrencyCode)}
                  aria-label="More currencies"
                  className="w-full appearance-none rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-ring"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                1 USD ={" "}
                {(rates[code] ?? 1).toLocaleString("en-US", { maximumFractionDigits: 4 })} {code}
                {ratesAt
                  ? ` · rate updated ${new Date(ratesAt).toLocaleDateString("en-US")}`
                  : " · offline reference rate"}
                . Monthly budget = daily × {daysInMonthKey(monthKeyOf())} days.
              </p>
            </section>
          )}
        </div>

        <div className="flex flex-col gap-4">
          {/* This month */}
          <section className="rounded-3xl border border-border bg-card p-5">
            <div className="flex items-baseline justify-between">
              <p className="text-[0.7rem] uppercase tracking-[0.18em] text-muted-foreground">
                {current.label}
              </p>
              <p className="text-xs text-muted-foreground">{current.daysLogged} days logged</p>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <p className={`tnum text-3xl font-semibold ${monthOver ? "text-over" : ""}`}>
                {money(current.spentUSD)}
              </p>
              <p className="text-sm text-muted-foreground">/ {money(current.capUSD)}</p>
            </div>
            <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  monthOver ? "bg-over" : "bg-under"
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className={`mt-3 text-sm ${monthOver ? "text-over" : "text-muted-foreground"}`}>
              {monthOver
                ? `Over the monthly budget by ${money(current.spentUSD - current.capUSD)}`
                : `${money(current.capUSD - current.spentUSD)} left this month`}
            </p>
            <button
              onClick={() => setPanel((p) => (p === "history" ? "none" : "history"))}
              className="mt-4 flex w-full items-center justify-center gap-1 rounded-full border border-border bg-background py-2.5 text-sm"
            >
              {panel === "history" ? "Hide history" : "View past months"}
              <ChevronDown
                className={`size-4 transition-transform ${panel === "history" ? "rotate-180" : ""}`}
              />
            </button>
          </section>

          {/* History */}
          {panel === "history" && (
            <section className="space-y-3">
              {monthKeys.map((mKey) => {
                const s = monthSummary(state.entries, mKey, state.dailyBudgetUSD);
                const isOver = s.spentUSD > s.capUSD;
                return (
                  <div key={mKey} className="rounded-3xl border border-border bg-card p-5">
                    <div className="flex items-baseline justify-between">
                      <p className="text-sm font-semibold">{s.label}</p>
                      <p
                        className={`tnum text-sm ${isOver ? "text-over" : "text-muted-foreground"}`}
                      >
                        {money(s.spentUSD)} / {money(s.capUSD)}
                      </p>
                    </div>
                    {s.days.length === 0 ? (
                      <p className="mt-2 text-xs text-muted-foreground">No meals logged.</p>
                    ) : (
                      <ul className="mt-3 divide-y divide-border">
                        {s.days.map((d) => {
                          const dayOver = d.amountUSD > state.dailyBudgetUSD;
                          return (
                            <li key={d.key} className="flex justify-between py-2 text-sm">
                              <span className="text-muted-foreground">
                                {new Date(`${d.key}T00:00:00`).toLocaleDateString("en-US", {
                                  day: "numeric",
                                  month: "short",
                                })}
                              </span>
                              <span className={`tnum ${dayOver ? "text-over" : ""}`}>
                                {money(d.amountUSD)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          {/* Export */}
          <section className="rounded-3xl border border-border bg-card p-5">
            <div className="flex items-center gap-2">
              <Download className="size-4 text-muted-foreground" />
              <p className="text-[0.7rem] uppercase tracking-[0.18em] text-muted-foreground">
                Export all data
              </p>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {EXPORTS.map((e) => (
                <button
                  key={e.id}
                  onClick={() => runExport(e.id)}
                  disabled={busy !== null}
                  className="rounded-xl border border-border bg-background py-2.5 text-sm disabled:opacity-50 hover:border-ring"
                >
                  {busy === e.id ? "…" : e.label}
                </button>
              ))}
            </div>
          </section>

          {!user && (
            <p className="text-center text-xs text-muted-foreground">
              Sign in with Google to back up your logs and use them on any device.
            </p>
          )}
        </div>
      </div>
    </main>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="size-4">
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.2 17.6 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.5 24.5c0-1.6-.15-3.2-.44-4.7H24v9h12.6c-.55 2.9-2.2 5.4-4.7 7l7.6 5.9c4.4-4.1 7-10.1 7-17.2z"
      />
      <path
        fill="#FBBC05"
        d="M10.4 28.7a14.8 14.8 0 0 1 0-9.4l-7.8-6.1a24 24 0 0 0 0 21.6l7.8-6.1z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.2 0 11.5-2 15.5-5.6l-7.6-5.9c-2.1 1.4-4.8 2.3-7.9 2.3-6.4 0-11.7-3.7-13.6-9.1l-7.8 6.1C6.5 42.6 14.6 48 24 48z"
      />
    </svg>
  );
}
