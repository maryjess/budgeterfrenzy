import {
  currencyInfo,
  daysInMonthKey,
  formatPlain,
  monthSummary,
  type BudgetState,
  type CurrencyCode,
  type Rates,
} from "./budget";

export type ExportFormat = "csv" | "xlsx" | "pdf" | "json";

type Row = { date: string; amount: string; budget: string; status: string };

function buildRows(
  state: BudgetState,
  rates: Rates,
  code: CurrencyCode,
  monthKeys: string[],
): { rows: Row[]; totals: { month: string; spent: string; cap: string }[] } {
  const rows: Row[] = [];
  const totals: { month: string; spent: string; cap: string }[] = [];
  for (const mKey of monthKeys) {
    const s = monthSummary(state.entries, mKey, state.dailyBudgetUSD);
    totals.push({
      month: s.label,
      spent: formatPlain(s.spentUSD, rates, code),
      cap: formatPlain(s.capUSD, rates, code),
    });
    for (const d of [...s.days].reverse()) {
      rows.push({
        date: d.key,
        amount: formatPlain(d.amountUSD, rates, code),
        budget: formatPlain(state.dailyBudgetUSD, rates, code),
        status: d.amountUSD > state.dailyBudgetUSD ? "Over" : "Within",
      });
    }
  }
  return { rows, totals };
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportData(
  format: ExportFormat,
  state: BudgetState,
  rates: Rates,
  monthKeys: string[],
) {
  const code = state.currency;
  const info = currencyInfo(code);
  const { rows, totals } = buildRows(state, rates, code, monthKeys);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `meal-budget-${stamp}`;
  const header = ["Date", `Amount (${code})`, `Daily budget (${code})`, "Status"];

  if (format === "json") {
    const payload = {
      exportedAt: new Date().toISOString(),
      currency: code,
      dailyBudget: Number(formatPlain(state.dailyBudgetUSD, rates, code)),
      exchangeRatePerUSD: rates[code] ?? 1,
      months: monthKeys.map((mKey) => {
        const s = monthSummary(state.entries, mKey, state.dailyBudgetUSD);
        return {
          month: mKey,
          label: s.label,
          daysInMonth: daysInMonthKey(mKey),
          daysLogged: s.daysLogged,
          monthlySpent: Number(formatPlain(s.spentUSD, rates, code)),
          monthlyBudget: Number(formatPlain(s.capUSD, rates, code)),
          days: [...s.days].reverse().map((d) => ({
            date: d.key,
            amount: Number(formatPlain(d.amountUSD, rates, code)),
          })),
        };
      }),
    };
    download(
      new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
      `${base}.json`,
    );
    return;
  }

  if (format === "csv") {
    const lines = [header.join(",")];
    for (const r of rows) lines.push([r.date, r.amount, r.budget, r.status].join(","));
    lines.push("");
    lines.push(["Month", `Total spent (${code})`, `Monthly budget (${code})`].join(","));
    for (const t of totals) lines.push([t.month, t.spent, t.cap].join(","));
    download(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }), `${base}.csv`);
    return;
  }

  if (format === "xlsx") {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const daily = XLSX.utils.aoa_to_sheet([
      header,
      ...rows.map((r) => [r.date, Number(r.amount), Number(r.budget), r.status]),
    ]);
    daily["!cols"] = [{ wch: 12 }, { wch: 16 }, { wch: 18 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, daily, "Daily");
    const monthly = XLSX.utils.aoa_to_sheet([
      ["Month", `Total spent (${code})`, `Monthly budget (${code})`],
      ...totals.map((t) => [t.month, Number(t.spent), Number(t.cap)]),
    ]);
    monthly["!cols"] = [{ wch: 18 }, { wch: 18 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, monthly, "Monthly");
    const out = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
    download(
      new Blob([out], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      `${base}.xlsx`,
    );
    return;
  }

  // pdf
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new JsPDF({ unit: "pt", format: "a4" });
  doc.setFontSize(16);
  doc.text("Meal Budget Report", 40, 48);
  doc.setFontSize(10);
  doc.text(
    `Currency: ${info.label} (${code})   ·   Exported ${stamp}   ·   Daily budget: ${formatPlain(
      state.dailyBudgetUSD,
      rates,
      code,
    )}`,
    40,
    66,
  );

  autoTable(doc, {
    startY: 88,
    head: [["Month", `Total spent (${code})`, `Monthly budget (${code})`]],
    body: totals.map((t) => [t.month, t.spent, t.cap]),
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [32, 84, 61] },
  });

  const y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  autoTable(doc, {
    startY: y + 24,
    head: [header],
    body: rows.map((r) => [r.date, r.amount, r.budget, r.status]),
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [32, 84, 61] },
  });

  doc.save(`${base}.pdf`);
}
