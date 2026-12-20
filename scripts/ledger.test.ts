import assert from "node:assert/strict";
import test from "node:test";
import { checkExpenses, checkRevenue, folderMonth, treatmentGroup, treatmentTimes, type PageReading } from "../lib/local/ledger";
import { DEFAULT_SETTINGS } from "../lib/local/types";

const source = "D:\\Salon\\Income\\12. December 2026\\photo.jpg";
const row = (service: string, values: Partial<PageReading["rows"][number]>) => ({ staff: "MAHRI 2", service, timeIn: null, timeOut: null, cash: null, card: null, vat: null, tf: null, uncertain: false, ...values });
const revenuePage = (change: Partial<PageReading> = {}): PageReading => ({
  pageType: "revenue", date: "2026-12-16", weekday: "WEDNESDAY",
  rows: [row("NAILS [OMBRE]", { card: 130, vat: 6.5, timeIn: "1:40", timeOut: "3:50" }), row("BLOWDRY", { tf: 105 }), row("LASHES", { cash: 100 })],
  totals: { total: 341.5, cash: 100, card: 130, vat: 6.5, tf: 105 }, expenseGroups: [], ...change,
});
const check = (page: PageReading, path = source, today = "2026-12-18") => checkRevenue(page, DEFAULT_SETTINGS, path, today);

test("a page that matches its written totals is approved, with VAT kept out of revenue", () => {
  const { records, problems } = check(revenuePage());
  assert.deepEqual(problems, []);
  assert.ok(records.every((record) => record.approved));
  assert.deepEqual(records.map((record) => record.amountCents), [13000, 10500, 10000]);
  assert.equal(records[0].vatCents, 650);
  assert.equal(records[0].employeeName, "Mahri 2");
  assert.deepEqual([records[0].startTime, records[0].endTime], ["13:40", "15:50"]);
});

test("a small VAT slip in the book is remarked on without holding the sales", () => {
  const { records, problems, remark } = check(revenuePage({ totals: { total: 341, cash: 100, card: 130, vat: 6, tf: 105 } }));
  assert.deepEqual(problems, []);
  assert.ok(records.every((record) => record.approved));
  assert.match(remark ?? "", /6\.50 but the page says 6\.00/);
});

test("a misread amount, missing summary or inconsistent date holds the whole page", () => {
  const held = [
    revenuePage({ rows: [row("NAILS", { card: 180, vat: 6.5 }), row("BLOWDRY", { tf: 105 }), row("LASHES", { cash: 100 })] }),
    revenuePage({ totals: { total: 341.5, cash: 100, card: 130, vat: 6.5, tf: null } }),
    revenuePage({ totals: { total: null, cash: 100, card: 130, vat: 6.5, tf: 105 } }),
    revenuePage({ weekday: "FRIDAY" }),
    revenuePage({ date: "2026-11-16", weekday: "MONDAY" }),
    revenuePage({ date: "2026-12-23" }),
    revenuePage({ date: null }),
  ];
  for (const page of held) {
    const { records, problems } = check(page);
    assert.ok(problems.length > 0);
    assert.ok(records.every((record) => !record.approved && record.notes?.includes("Check:")));
  }
});

test("folder months, treatment groups and times without am/pm are understood", () => {
  assert.equal(folderMonth(source), "2026-12");
  assert.equal(folderMonth("D:\\Salon\\photo.jpg"), null);
  assert.equal(treatmentGroup("GEL POLISH FEET [CATEYE] + REMOVAL", {}), "Gel Polish Feet");
  assert.equal(treatmentGroup("NAILS + REMOVAL", { nails: "Nail extensions" }), "Nail extensions");
  assert.deepEqual(treatmentTimes("11:00am", "12:00"), ["11:00", "12:00"]);
  assert.deepEqual(treatmentTimes("8:00pm", "10:13pm"), ["20:00", "22:13"]);
  assert.deepEqual(treatmentTimes("4:30", "unclear"), ["16:30", null]);
});

test("expense groups need a matching total, and owner payments always wait", () => {
  const entry = (description: string, amount: number, date: string | null, nonOperating = false) => ({ date, description, amount, category: "Salon supplies", paymentMethod: null, nonOperating, uncertain: false });
  const { records } = checkExpenses({ ...revenuePage(), pageType: "expense", rows: [], expenseGroups: [
    { recap: false, statedTotal: 60, entries: [entry("Lash glue", 40, "2026-11-07"), entry("Bunk bed", 20, null)] },
    { recap: false, statedTotal: null, entries: [entry("Ad", 610, "2026-10-02")] },
    { recap: false, statedTotal: 10000, entries: [entry("Balance to madam", 10000, "2026-10-03", true)] },
    { recap: true, statedTotal: 60, entries: [entry("Products", 60, "2026-11-30")] },
  ] }, DEFAULT_SETTINGS, "2026-12-18");
  assert.deepEqual(records.map((record) => record.approved), [true, true, false, false]);
  assert.equal(records[1].expenseDate, "2026-11-07");
});
