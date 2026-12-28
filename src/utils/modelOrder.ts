import type { MotoModel } from "../types";

const KNOWN: Record<string, number> = {
  "pop 110": 110,
  "biz 125": 125,
  "elite 125": 125,
  "pcx 160": 160,
  "adv 160": 160,
  "x-adv": 750,
  "nc 750": 750,
  "africa twin": 1100,
  "crf 1100": 1100,
  "gold wing": 1800,
  "gl 1800": 1800,
};

export function modelDisplacement(
  m: Pick<MotoModel, "name"> & { displacement_cc?: number | null }
): number {
  if (m.displacement_cc) return m.displacement_cc;
  const name = m.name.trim().toLowerCase();
  if (name === "gl") return 1800;
  if (name === "trx" || name.includes("trx 420") || name.includes("trx420")) return 420;
  for (const [k, v] of Object.entries(KNOWN)) if (name.includes(k)) return v;
  const nums = [...name.matchAll(/(\d{2,4})/g)]
    .map((x) => Number(x[1]))
    .filter((n) => n >= 50 && n <= 2000);
  return nums.length ? Math.max(...nums) : 9999;
}

export function compareModelsByDisplacement(a: MotoModel, b: MotoModel): number {
  return modelDisplacement(a) - modelDisplacement(b) || a.name.localeCompare(b.name, "pt-BR");
}

export function sortModelsByDisplacement<T extends MotoModel>(models: T[]): T[] {
  const seen = new Set<string>();
  return [...models]
    .filter((m) => {
      const k = m.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .replace(/(twister|abs|cbs)$/, "");
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort(compareModelsByDisplacement);
}

export function modelCategoryLabel(m: Pick<MotoModel, "segment_slug"> & { category?: string; name?: string }): string { const nm = String(m.name || "").toLowerCase(); if (/(pcx|elite|adv\s*160|forza|x-adv)/.test(nm)) return "Scooter"; if (/(africa twin|bros|xre|sahara|tornado|cb 500x|nx 500|nc 750|transalp)/.test(nm)) return "Adventure"; if (/(crf\s*(250f|300f|450)|trx|^honda crf$|^crf$)/.test(nm)) return "Off Road"; if (/gold wing/.test(nm)) return "Touring"; if (/cbr/.test(nm)) return "Sport";
  const nm = String(m.name || "").toLowerCase(); if (/(pcx|elite|adv\s*160|forza|x-adv)/.test(nm)) return "Scooter"; if (/(africa twin|bros|xre|sahara|tornado|cb 500x|nx 500|nc 750|transalp)/.test(nm)) return "Adventure"; if (/(crf\s*(250f|300f|450)|trx|^honda crf$|^crf$)/.test(nm)) return "Off Road"; if (/gold wing/.test(nm)) return "Touring"; if (/cbr/.test(nm)) return "Sport"; if (/(pop|biz|\bcg\b|cb 300f|hornet|cb 650r|cb 1000)/.test(nm)) return "Street"; const raw = String(m.category || m.segment_slug || "Outras").trim();
  const raw = String(m.category || m.segment_slug || "Outras").trim(); const key = raw.toLowerCase().replace(/[_-]+/g, " ");
  if (key.includes("adventure")) return "Adventure";
  if (key.includes("off")) return "Off Road";
  if (key.includes("street")) return "Street";
  if (key.includes("scooter")) return "Scooter";
  if (key.includes("sport")) return "Sport";
  if (key.includes("touring")) return "Touring";
  return raw ? raw.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "Outras";
}

export function groupModelsByCategory<T extends MotoModel>(
  models: T[]
): { label: string; models: T[] }[] {
  const order = ["Street", "Adventure", "Off Road", "Scooter", "Sport", "Touring"];
  const groups = new Map<string, T[]>();
  for (const m of sortModelsByDisplacement(models)) {
    const label = modelCategoryLabel(m);
    groups.set(label, [...(groups.get(label) || []), m]);
  }
  return [...groups.entries()]
    .sort((a, b) => {
      const ia = order.indexOf(a[0]);
      const ib = order.indexOf(b[0]);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a[0].localeCompare(b[0], "pt-BR");
    })
    .map(([label, ms]) => ({ label, models: ms }));
}

function normalizeVehicleMatchText(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^honda[\s/-]+/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactVehicleKey(raw: string): string {
  return normalizeVehicleMatchText(raw).replace(/\s+/g, "");
}

function resolveCanonicalVehicleFamilyKey(raw: string): string {
  const norm = normalizeVehicleMatchText(raw);
  const compact = norm.replace(/\s+/g, "");
  if (!norm) return "";

  if (/\bpop\s*110/.test(norm) || compact.includes("pop110")) return "pop110";
  if (/\bbiz\s*125/.test(norm) || compact.includes("biz125")) return "biz125";
  if (/\belite\s*125/.test(norm) || compact.includes("elite125")) return "elite125";
  if (/\bpcx\s*160/.test(norm) || compact.includes("pcx160")) return "pcx160";
  if (/\badv\s*160/.test(norm) || compact.includes("adv160")) return "adv160";
  if (/\bx\s*adv\b/.test(norm) || compact.includes("xadv")) return "xadv";
  if (/\b(?:bros|nxr)\s*160/.test(norm) || /\bnxr160/.test(compact) || /\bbros160/.test(compact)) {
    return "nxrbros160";
  }
  if (/\bcg\s*160/.test(norm) || compact.includes("cg160")) return "cg160";
  if (/\bxre\s*190/.test(norm) || compact.includes("xre190")) return "xre190";
  // Check off-road CRF/TRX strictly before CB 300F so CRF 300F never matches CB 300F Twister
  if (/\bcrf\s*250/.test(norm) || compact.includes("crf250")) return "crf250f";
  if (/\bcrf\s*300/.test(norm) || compact.includes("crf300")) return "crf300f";
  if (/\bcrf\s*450/.test(norm) || compact.includes("crf450")) return "crf450";
  if (/\btrx\s*420/.test(norm) || compact.includes("trx420") || norm === "trx") return "trx420";
  if (/\bcb\s*300/.test(norm) || compact.includes("cb300f") || norm.includes("twister 300")) {
    return "cb300ftwister";
  }
  if (/\bsahara\s*300/.test(norm) || compact.includes("sahara300")) return "sahara300";
  if (/\btornado\b/.test(norm) || /\bxr\s*300/.test(norm) || compact.includes("xr300")) {
    return "xr300ltornado";
  }
  if (/\bforza\s*350/.test(norm) || compact.includes("forza350")) return "forza350";
  if (/\bcb\s*500\s*x\b/.test(norm) || compact.includes("cb500x")) return "cb500x";
  if (
    /\bhornet\s*500/.test(norm) ||
    /\bcb\s*500\s*hornet\b/.test(norm) ||
    /\bcb\s*hornet\s*500\b/.test(norm) ||
    compact.includes("cb500hornet") ||
    compact.includes("cbhornet500")
  ) {
    return "cbhornet500";
  }
  if (/\bnx\s*500/.test(norm) || compact.includes("nx500")) return "nx500";
  if (/\bcbr\s*650/.test(norm) || compact.includes("cbr650")) return "cbr650r";
  if (/\bcb\s*650/.test(norm) || compact.includes("cb650")) return "cb650r";
  if (/\b(?:hornet\s*750|cb\s*750)/.test(norm) || compact.includes("cbhornet750")) {
    return "cbhornet750";
  }
  if (/\bnc\s*750.*dct\b/.test(norm) || compact.includes("nc750xdct")) return "nc750xdct";
  if (/\bnc\s*750/.test(norm) || compact.includes("nc750")) return "nc750x";
  if (/\btransalp\b/.test(norm) || /\bxl\s*750/.test(norm)) return "xl750transalp";
  if (/\bcbr\s*1000/.test(norm) || compact.includes("cbr1000") || norm.includes("fireblade")) {
    return "cbr1000rrr";
  }
  if (/\bhornet\s*1000/.test(norm) || /\bcb\s*1000\s*hornet/.test(norm) || compact.includes("cbhornet1000")) {
    return "cbhornet1000";
  }
  if (/\bcb\s*1000\s*r\b/.test(norm) || compact.includes("cb1000r")) return "cb1000r";
  if ((/\bafrica\s*twin/.test(norm) || /\bcrf\s*1100/.test(norm)) && /\bdct\b/.test(norm)) {
    return "crf1100africatwindct";
  }
  if (/\bafrica\s*twin/.test(norm) || /\bcrf\s*1100/.test(norm)) return "crf1100africatwin";
  if (/\bgold\s*wing/.test(norm) || /\bgl\s*1800/.test(norm) || compact.includes("gl1800")) {
    return "gl1800goldwing";
  }
  return "";
}

/**
 * Safely matches a BOX order vehicle label to a catalog MotoModel that has an image_url.
 * Returns null if there is no high-confidence match or if the matched model has no photo.
 */
export function matchCatalogModelForVehicle<T extends Pick<MotoModel, "id" | "name" | "image_url">>(
  vehicleName: string | null | undefined,
  catalogModels: readonly T[] | null | undefined
): T | null {
  if (!vehicleName || !Array.isArray(catalogModels) || catalogModels.length === 0) {
    return null;
  }
  const vehicleNorm = normalizeVehicleMatchText(vehicleName);
  if (!vehicleNorm || vehicleNorm === "—" || vehicleNorm === "-") return null;
  const vehicleCompact = compactVehicleKey(vehicleName);

  const modelsWithPhoto = catalogModels.filter((m) => Boolean(m && m.image_url?.trim()));
  if (modelsWithPhoto.length === 0) return null;

  // 1. Exact normalized match
  for (const model of modelsWithPhoto) {
    if (normalizeVehicleMatchText(model.name) === vehicleNorm) {
      return model;
    }
    if (compactVehicleKey(model.name) === vehicleCompact && vehicleCompact.length >= 4) {
      return model;
    }
  }

  // 2. Canonical family key match (strict, avoids CRF 300F -> CB 300F or CBR -> CB mistakes)
  const vehicleFamily = resolveCanonicalVehicleFamilyKey(vehicleName);
  if (vehicleFamily) {
    const familyMatch = modelsWithPhoto.find(
      (model) => resolveCanonicalVehicleFamilyKey(model.name) === vehicleFamily
    );
    if (familyMatch) return familyMatch;
    return null;
  }

  // 3. Conservative full-token match only for unlisted/custom models (longest name first)
  const vehicleTokens = new Set(vehicleNorm.split(" ").filter(Boolean));
  const candidates = modelsWithPhoto
    .map((model) => {
      const mNorm = normalizeVehicleMatchText(model.name);
      const tokens = mNorm.split(" ").filter((t) => t.length >= 2);
      return { model, mNorm, tokens };
    })
    .filter(({ tokens }) => tokens.length >= 2 && tokens.every((t) => vehicleTokens.has(t)))
    .sort((a, b) => b.mNorm.length - a.mNorm.length);

  return candidates.length > 0 ? candidates[0].model : null;
}

