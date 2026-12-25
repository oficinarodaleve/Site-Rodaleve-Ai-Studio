import type { MotorcycleModel } from "../types";
const KNOWN: Record<string, number> = { "pop 110": 110, "biz 125": 125, "elite 125": 125, "pcx 160": 160, "adv 160": 160, "x-adv": 750, "nc 750": 750, "africa twin": 1100, "crf 1100": 1100, "gold wing": 1800, "gl 1800": 1800 };
export function modelDisplacement(m: Pick<MotorcycleModel, "name"> & { displacement_cc?: number | null }): number {
  if (m.displacement_cc) return m.displacement_cc;
  const name = m.name.trim().toLowerCase(); if (name === 'gl') return 1800; if (name === 'trx') return 420;
  for (const [k, v] of Object.entries(KNOWN)) if (name.includes(k)) return v;
  const nums = [...name.matchAll(/(\d{2,4})/g)].map((x) => Number(x[1])).filter((n) => n >= 50 && n <= 2000);
  return nums.length ? Math.max(...nums) : 9999;
}
export function compareModelsByDisplacement(a: MotorcycleModel, b: MotorcycleModel): number {
  return modelDisplacement(a) - modelDisplacement(b) || a.name.localeCompare(b.name, "pt-BR");
}
export function sortModelsByDisplacement<T extends MotorcycleModel>(models: T[]): T[] {
  const seen = new Set<string>();
  return [...models].filter((m) => { const k = m.name.trim().toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(twister|abs|cbs)$/, ''); if (seen.has(k)) return false; seen.add(k); return true; }).sort(compareModelsByDisplacement);
}
export function modelCategoryLabel(m: MotorcycleModel): string {
  const raw = String((m as any).category || m.segment_slug || "Outras").trim();
  const key = raw.toLowerCase().replace(/[_-]+/g, " ");
  if (key.includes("adventure")) return "Adventure";
  if (key.includes("off")) return "Off Road";
  if (key.includes("street")) return "Street";
  if (key.includes("scooter")) return "Scooter";
  if (key.includes("sport")) return "Sport";
  if (key.includes("touring")) return "Touring";
  return raw ? raw.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "Outras";
}
export function groupModelsByCategory<T extends MotorcycleModel>(models: T[]): { label: string; models: T[] }[] {
  const order = ["Street", "Adventure", "Off Road", "Scooter", "Sport", "Touring"];
  const groups = new Map<string, T[]>();
  for (const m of sortModelsByDisplacement(models)) { const label = modelCategoryLabel(m); groups.set(label, [...(groups.get(label) || []), m]); }
  return [...groups.entries()].sort((a, b) => { const ia = order.indexOf(a[0]); const ib = order.indexOf(b[0]); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a[0].localeCompare(b[0], "pt-BR"); }).map(([label, ms]) => ({ label, models: ms }));
}
