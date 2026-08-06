import { supabase } from "@/integrations/supabase/client";
import { defaultState, type BudgetState, type CurrencyCode, type Entries } from "./budget";

/** Fetch the signed-in user's cloud budget state, or null when they have none yet. */
export async function fetchCloudState(userId: string): Promise<BudgetState | null> {
  const { data, error } = await supabase
    .from("budget_state")
    .select("daily_budget_usd, currency, theme, entries")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) return null;

  return {
    dailyBudgetUSD: Number(data.daily_budget_usd) || defaultState.dailyBudgetUSD,
    currency: (data.currency as CurrencyCode) ?? defaultState.currency,
    theme: data.theme === "dark" ? "dark" : "light",
    entries: (data.entries as Entries | null) ?? {},
  };
}

export async function pushCloudState(userId: string, state: BudgetState): Promise<void> {
  await supabase.from("budget_state").upsert(
    {
      user_id: userId,
      daily_budget_usd: state.dailyBudgetUSD,
      currency: state.currency,
      theme: state.theme,
      entries: state.entries,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
}

/** Cloud wins on settings; day entries are unioned so local-only days aren't lost. */
export function mergeStates(cloud: BudgetState, local: BudgetState): BudgetState {
  return {
    ...cloud,
    entries: { ...local.entries, ...cloud.entries },
  };
}
