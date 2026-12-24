// Auto-generated from public/assets/aistudio/cadastro-final-modelos-revisoes_1b10c87b.csv
// Total CSV rows: 898 | Models: 27 | Parts: 96

export interface CsvPartDefinition {
  code: string;
  description: string;
  unit: string;
  default_qty: number;
  price: number;
  mode: 'auto';
  is_optional: number;
  is_kit: boolean;
  price_pending: boolean;
  microwork_price: number | null;
  sync_status: string;
}

export interface CsvRevisionPartEntry {
  part_code: string;
  quantity: number;
  unit_price: number | null;
  price_pending?: boolean;
}

export interface CsvModelRevision {
  revision_number: number;
  km: string;
  tmo: number;
  individual_parts: CsvRevisionPartEntry[];
  kit_parts: CsvRevisionPartEntry[];
  is_verification_only: boolean;
}

export interface CsvModelVariant {
  modelo_pdf: string;
  tmo_by_revision: number[];
  revisions: Record<number, CsvModelRevision>;
}

export interface CsvModelOilConfig {
  part_code: string;
  quantity: number;
  oil_liters: number;
  oil_sale_mode: 'exact' | 'closed_bottle_1l';
  oil_revs: number[];
  optional_codes: string[];
}

export interface CsvModelCatalogEntry {
  csv_name: string;
  catalog_key: string;
  segment_slug: 'cub_scooter' | 'street_trail';
  segment_label: string;
  status_site: 'ja_cadastrado' | 'cadastrado_incompleto_completar' | 'faltante_cadastrar';
  recommended_image_url: string | null;
  recommended_oil_config: CsvModelOilConfig | null;
  primary_modelo_pdf: string;
  tmo_by_revision: number[];
  revisions: Record<number, CsvModelRevision>;
  variants: CsvModelVariant[];
}

export const CSV_PARTS_CATALOG: CsvPartDefinition[] = [
  {
    "code": "90401KRMR20",
    "description": "Arruela Dreno 12,5 x 20",
    "unit": "UN",
    "default_qty": 1,
    "price": 11.51,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 11.51,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12365K1MT00",
    "description": "Guarnição tampa de válvula ADM",
    "unit": "UN",
    "default_qty": 1,
    "price": 4.86,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 4.86,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12375K1MT00",
    "description": "Guarnição tampa de válvula ESC",
    "unit": "UN",
    "default_qty": 1,
    "price": 4.86,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 4.86,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91356KWV000",
    "description": "Anel, Vedação, 30 mm",
    "unit": "UN",
    "default_qty": 1,
    "price": 6.09,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 6.09,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91303KRM840",
    "description": "Anel, Vedação, 13,8 x 2,5",
    "unit": "UN",
    "default_qty": 1,
    "price": 6.25,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 6.25,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "0123BK62305",
    "description": "Kit Revisão 3ª/5ª (POP 110i)",
    "unit": "KIT",
    "default_qty": 1,
    "price": 157.37,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": true,
    "price_pending": false,
    "microwork_price": 157.37,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "31916KRM841",
    "description": "Vela de ignição",
    "unit": "UN",
    "default_qty": 1,
    "price": 50.91,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 50.91,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "11394K1MT01",
    "description": "Junta tampa lateral direita",
    "unit": "UN",
    "default_qty": 1,
    "price": 58.94,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 58.94,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "15439K09C51",
    "description": "Junta rotor filtro de óleo",
    "unit": "UN",
    "default_qty": 1,
    "price": 35.36,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 35.36,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17211KWGB00",
    "description": "Filtro de ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 45.53,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 45.53,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "0123BK1H305",
    "description": "Kit Revisão 3ª/5ª (BIZ 125)",
    "unit": "KIT",
    "default_qty": 1,
    "price": 210.95,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": true,
    "price_pending": false,
    "microwork_price": 210.95,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "31917KPH901",
    "description": "Vela de ignição (CPR7EA-9) (NGK)",
    "unit": "UN",
    "default_qty": 1,
    "price": 64.48,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 64.48,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "18291GE2920",
    "description": "Junta, tubo escape",
    "unit": "UN",
    "default_qty": 1,
    "price": 43.78,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 43.78,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17220K1HB50",
    "description": "Elemento filtro de ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 76.74,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 76.74,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "90401KWPF00",
    "description": "Arruela, Plugue Drenagem 12 mm",
    "unit": "UN",
    "default_qty": 1,
    "price": 12.88,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 12.88,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391K0LD01",
    "description": "Junta, Tampa do Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 130.99,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 130.99,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "90543MV9670",
    "description": "Coxim Borracha, Fixação",
    "unit": "UN",
    "default_qty": 1,
    "price": 12.61,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 12.61,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "31918K0LD01",
    "description": "Vela de Ignição",
    "unit": "UN",
    "default_qty": 1,
    "price": 76.17,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 76.17,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91303K0LD00",
    "description": "O-RING, 31,2 x 2,4",
    "unit": "UN",
    "default_qty": 1,
    "price": 7.2,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 7.2,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "11395K1JB00",
    "description": "Junta, Tampa Esquerda",
    "unit": "UN",
    "default_qty": 1,
    "price": 162.04,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 162.04,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "11396K1JB00",
    "description": "Junta Espaçador",
    "unit": "UN",
    "default_qty": 1,
    "price": 87.28,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 87.28,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17210K1JD00",
    "description": "Elemento Jogo, Filtro de Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 74.08,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 74.08,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "23100K0LDK1",
    "description": "Correia, Transmissão",
    "unit": "UN",
    "default_qty": 1,
    "price": 331.6,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 331.6,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391K0RV01",
    "description": "Guarnição da Tampa de Válvula",
    "unit": "UN",
    "default_qty": 1,
    "price": 71.52,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 71.52,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "0904BK0R305",
    "description": "Kit Revisão 3ª (PCX 160 / ADV 160)",
    "unit": "KIT",
    "default_qty": 1,
    "price": 387.51,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": true,
    "price_pending": false,
    "microwork_price": 387.51,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "31917K0RV01",
    "description": "Vela Ignição (LMAR8L-9) (NGK)",
    "unit": "UN",
    "default_qty": 1,
    "price": 73.23,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 73.23,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91303K0RV01",
    "description": "Anel O-ring 31,2x2,4",
    "unit": "UN",
    "default_qty": 1,
    "price": 6.2,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 6.2,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91384KRW900",
    "description": "O-ring, 38,8x1,9",
    "unit": "UN",
    "default_qty": 1,
    "price": 17.33,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 17.33,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91211KN7671",
    "description": "Retentor Flange",
    "unit": "UN",
    "default_qty": 1,
    "price": 52.17,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 52.17,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "11395K1NV01",
    "description": "Junta Tampa Esquerda",
    "unit": "UN",
    "default_qty": 1,
    "price": 74.33,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 74.33,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17210K1ZT00",
    "description": "Elemento Filtro de Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 95.62,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 95.62,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "23100K1ZJ11",
    "description": "Correia de Transmissão",
    "unit": "UN",
    "default_qty": 1,
    "price": 346.56,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 346.56,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "11395K1ZJ11",
    "description": "Junta Tampa Esquerda",
    "unit": "UN",
    "default_qty": 1,
    "price": 74.33,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 74.33,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "0123BKRE305",
    "description": "Kit Revisão 2ª/4ª/6ª (CG 160 / Bros 160 / XRE 190)",
    "unit": "KIT",
    "default_qty": 1,
    "price": 69.47,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": true,
    "price_pending": false,
    "microwork_price": 69.47,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391KREG02",
    "description": "Junta, Tampa Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 32.06,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 32.06,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12395KREG00",
    "description": "Anel Vedação 72,8x8",
    "unit": "UN",
    "default_qty": 1,
    "price": 15.09,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 15.09,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91305KRM840",
    "description": "Anel Vedação 31,7x2,4",
    "unit": "UN",
    "default_qty": 1,
    "price": 17.6,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 17.6,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "0123DKRE305",
    "description": "Kit Revisão 3ª/5ª (CG 160 / Bros 160 / XRE 190)",
    "unit": "KIT",
    "default_qty": 1,
    "price": 144.76,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": true,
    "price_pending": false,
    "microwork_price": 144.76,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "15459K70630",
    "description": "Junta, Capa Filtro Óleo",
    "unit": "UN",
    "default_qty": 1,
    "price": 8.07,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 8.07,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "11393KVSM21",
    "description": "Junta, Tampa Direita",
    "unit": "UN",
    "default_qty": 1,
    "price": 44.85,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 44.85,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "18291MN5650",
    "description": "Junta, Tubo Escape",
    "unit": "UN",
    "default_qty": 1,
    "price": 35.64,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 35.64,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17211KVSF00",
    "description": "Elemento Comp. Filtro Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 86.14,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 86.14,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17211K1S900",
    "description": "Elemento filtro ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 173.21,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 173.21,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "15412HM5A10",
    "description": "Filtro de óleo",
    "unit": "UN",
    "default_qty": 1,
    "price": 126.7,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 126.7,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91302KF0003",
    "description": "Anel o'ring 54x2,4",
    "unit": "UN",
    "default_qty": 1,
    "price": 63.95,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 63.95,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "0904BK2K305",
    "description": "Kit Revisão 3ª (CB 300F Twister)",
    "unit": "KIT",
    "default_qty": 1,
    "price": 548.32,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": true,
    "price_pending": false,
    "microwork_price": 548.32,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "16910KVKB22",
    "description": "Filtro de combustível",
    "unit": "UN",
    "default_qty": 1,
    "price": 73.44,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 73.44,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391K2KD00",
    "description": "Guarnição tampa de válvula",
    "unit": "UN",
    "default_qty": 1,
    "price": 211.77,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 211.77,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91301ML7003",
    "description": "O-RING, 48,1X3,6",
    "unit": "UN",
    "default_qty": 1,
    "price": 33.47,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 33.47,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17211K2KD00",
    "description": "Filtro de ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 193.82,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 193.82,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "31907KWTD21",
    "description": "Vela de ignição",
    "unit": "UN",
    "default_qty": 1,
    "price": 259.97,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 259.97,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17211K3HB00",
    "description": "Filtro de ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 208.26,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 208.26,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "16910KWT305",
    "description": "Filtro de combustível",
    "unit": "UN",
    "default_qty": 1,
    "price": 114.16,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 114.16,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "9410912000",
    "description": "Arruela, Plugue Drenagem, 12mm",
    "unit": "UN",
    "default_qty": 1,
    "price": 4.54,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 4.54,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "15410MFJD02",
    "description": "Cartucho, Filtro Óleo (WAKO)",
    "unit": "UN",
    "default_qty": 1,
    "price": 276.84,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 276.84,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "11395K1BT00",
    "description": "Junta Tampa Lateral Esq.",
    "unit": "UN",
    "default_qty": 1,
    "price": 74.67,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 74.67,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91301K04930",
    "description": "Anel, Vedação 16.5X1.5",
    "unit": "UN",
    "default_qty": 1,
    "price": 14.75,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 14.75,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91211K53D01",
    "description": "Retentor, Flange Movido 40X47X4",
    "unit": "UN",
    "default_qty": 1,
    "price": 24.62,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 24.62,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91352KM1003",
    "description": "Anel, Vedação 47X1.9 (NOK)",
    "unit": "UN",
    "default_qty": 1,
    "price": 25.74,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 25.74,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17210K1BU10",
    "description": "Elemento Jogo, Filtro Ar (WL)",
    "unit": "UN",
    "default_qty": 1,
    "price": 207.75,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 207.75,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91303377000",
    "description": "Anel, Vedação 13.8X2.5",
    "unit": "UN",
    "default_qty": 1,
    "price": 6.25,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 6.25,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391K1BT00",
    "description": "Junta, Tampa Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 82.06,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 82.06,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "90474333000",
    "description": "Arruela, Vedação, 8mm",
    "unit": "UN",
    "default_qty": 1,
    "price": 35.84,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 35.84,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "23100K1BT02",
    "description": "Correia, Transmissão",
    "unit": "UN",
    "default_qty": 1,
    "price": 338.76,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 338.76,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17211MKPJ00",
    "description": "Elemento, Filtro Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 211.79,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 211.79,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391MGZJ00",
    "description": "Junta Comp., Tampa Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 252.72,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 252.72,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17210MKND50",
    "description": "Elemento Comp., Filtro Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 391.7,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 391.7,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391MJED00",
    "description": "Junta Comp., Tampa Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 662.45,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 662.45,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17210MLBD00",
    "description": "Elemento, Filtro de Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 487.58,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 487.58,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12229MLBD00",
    "description": "Retentor, Tubo Vela",
    "unit": "UN",
    "default_qty": 1,
    "price": 77.66,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 77.66,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391MLBD00",
    "description": "Junta Comp., Tampa Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 251.12,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 251.12,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17210MKTD00",
    "description": "Elemento Comp., Filtro Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 585.39,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 585.39,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391MGSD30",
    "description": "Junta, Tampa Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 257.64,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 257.64,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91303KPS730",
    "description": "Anel, Vedação, 35 x 3 (ARAI)",
    "unit": "UN",
    "default_qty": 1,
    "price": 11.4,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 11.4,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91344PC9004",
    "description": "Anel, Vedação, 29 x 2,4 (NOK)",
    "unit": "UN",
    "default_qty": 1,
    "price": 26.38,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 26.38,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91344K64NN2",
    "description": "Anel, Vedação 29 x 3,4 (NOK)",
    "unit": "UN",
    "default_qty": 1,
    "price": 25.72,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 25.72,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "15412MGSD21",
    "description": "Cartucho, Filtro de Óleo da Embreagem",
    "unit": "UN",
    "default_qty": 1,
    "price": 177.25,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 177.25,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91302PA9003",
    "description": "Anel de Vedação (ARAI) 39,8 x 2,2",
    "unit": "UN",
    "default_qty": 1,
    "price": 40.49,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 40.49,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91302K0G911",
    "description": "Anel de Vedação (ARAI) 39,8 x 2,2",
    "unit": "UN",
    "default_qty": 1,
    "price": 35.23,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 35.23,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "15412MGSD01",
    "description": "Elemento, Filtro Óleo",
    "unit": "UN",
    "default_qty": 1,
    "price": 0,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": true,
    "microwork_price": null,
    "sync_status": "Preço pendente (aguardando sync)"
  },
  {
    "code": "90545KF0000",
    "description": "Arruela, Plugue Drenagem, 12 mm",
    "unit": "UN",
    "default_qty": 1,
    "price": 13.29,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 13.29,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91303KK3930",
    "description": "Anel de Vedação 35x3 (ARAI)",
    "unit": "UN",
    "default_qty": 1,
    "price": 0,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": true,
    "microwork_price": null,
    "sync_status": "Preço pendente (aguardando sync)"
  },
  {
    "code": "17210MKJD00",
    "description": "Elemento Comp., Filtro de Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 662.66,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 662.66,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "90442397000",
    "description": "Arruela, Vedação, 6mm",
    "unit": "UN",
    "default_qty": 1,
    "price": 16.78,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 16.78,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391MCJ000",
    "description": "Junta, Tampa Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 1215.63,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 1215.63,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17210MKSE00",
    "description": "Elemento Comp., Filtro de Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 568.06,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 568.06,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391HL4000",
    "description": "Junta, Tampa Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 410.54,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 410.54,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "91356425005",
    "description": "Anel, Vedação, 29,7x2,4 (NOK)",
    "unit": "UN",
    "default_qty": 1,
    "price": 28.18,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 28.18,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12229HL4000",
    "description": "Retentor, Tubo Vela",
    "unit": "UN",
    "default_qty": 1,
    "price": 65.34,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 65.34,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17210MKRG20",
    "description": "Elemento Comp. Filtro de Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 649.96,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 649.96,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391MKRD10",
    "description": "Junta Comp. Tampa Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 1113.28,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 1113.28,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17210MKRGH0",
    "description": "Elemento Comp., Filtro de Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 649.96,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 649.96,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "17210MKCA00",
    "description": "Elemento Comp., Filtro Ar",
    "unit": "UN",
    "default_qty": 1,
    "price": 1038.75,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 1038.75,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "31917MKCA01",
    "description": "Vela, Ignição (CR6HSB-9) (NGK)",
    "unit": "UN",
    "default_qty": 1,
    "price": 265.57,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 265.57,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12491MKCA00",
    "description": "Junta Comp., Esquerda Tampa Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 1025.98,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 1025.98,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  },
  {
    "code": "12391MKCA00",
    "description": "Junta Comp., Direita Tampa Cabeçote",
    "unit": "UN",
    "default_qty": 1,
    "price": 1025.98,
    "mode": "auto",
    "is_optional": 0,
    "is_kit": false,
    "price_pending": false,
    "microwork_price": 1025.98,
    "sync_status": "Sincronizado (CSV Honda/MicroWork)"
  }
];

export const CSV_MODELS_CATALOG: CsvModelCatalogEntry[] = [
  {
    "csv_name": "POP 110i",
    "catalog_key": "pop110i",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "POP110i (2025~2026)",
    "tmo_by_revision": [
      0.5,
      0.8,
      2.8,
      0.7,
      3.7,
      0.6,
      2.9
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.5,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.8,
        "individual_parts": [
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 2.8,
        "individual_parts": [
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "11394K1MT01",
            "quantity": 1,
            "unit_price": 58.94,
            "price_pending": false
          },
          {
            "part_code": "15439K09C51",
            "quantity": 1,
            "unit_price": 35.36,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0123BK62305",
            "quantity": 1,
            "unit_price": 157.37
          }
        ],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.7,
        "individual_parts": [
          {
            "part_code": "17211KWGB00",
            "quantity": 1,
            "unit_price": 45.53,
            "price_pending": false
          },
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 3.7,
        "individual_parts": [
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "11394K1MT01",
            "quantity": 1,
            "unit_price": 58.94,
            "price_pending": false
          },
          {
            "part_code": "15439K09C51",
            "quantity": 1,
            "unit_price": 35.36,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0123BK62305",
            "quantity": 1,
            "unit_price": 157.37
          }
        ],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.6,
        "individual_parts": [
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 2.9,
        "individual_parts": [
          {
            "part_code": "17211KWGB00",
            "quantity": 1,
            "unit_price": 45.53,
            "price_pending": false
          },
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "11394K1MT01",
            "quantity": 1,
            "unit_price": 58.94,
            "price_pending": false
          },
          {
            "part_code": "15439K09C51",
            "quantity": 1,
            "unit_price": 35.36,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "POP110i (2025~2026)",
        "tmo_by_revision": [
          0.5,
          0.8,
          2.8,
          0.7,
          3.7,
          0.6,
          2.9
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.5,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.8,
            "individual_parts": [
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.8,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1,
                "unit_price": 58.94,
                "price_pending": false
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1,
                "unit_price": 35.36,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BK62305",
                "quantity": 1,
                "unit_price": 157.37
              }
            ],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.7,
            "individual_parts": [
              {
                "part_code": "17211KWGB00",
                "quantity": 1,
                "unit_price": 45.53,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 3.7,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1,
                "unit_price": 58.94,
                "price_pending": false
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1,
                "unit_price": 35.36,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BK62305",
                "quantity": 1,
                "unit_price": 157.37
              }
            ],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.6,
            "individual_parts": [
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2.9,
            "individual_parts": [
              {
                "part_code": "17211KWGB00",
                "quantity": 1,
                "unit_price": 45.53,
                "price_pending": false
              },
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1,
                "unit_price": 58.94,
                "price_pending": false
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1,
                "unit_price": 35.36,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      },
      {
        "modelo_pdf": "POP110i ES (2027)",
        "tmo_by_revision": [
          0.3,
          1.2,
          2,
          1.2,
          2,
          0.9,
          2.2
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.3,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 1.2,
            "individual_parts": [
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1,
                "unit_price": 58.94,
                "price_pending": false
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1,
                "unit_price": 35.36,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BK62305",
                "quantity": 1,
                "unit_price": 157.37
              }
            ],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1.2,
            "individual_parts": [
              {
                "part_code": "17211KWGB00",
                "quantity": 1,
                "unit_price": 45.53,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 2,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1,
                "unit_price": 58.94,
                "price_pending": false
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1,
                "unit_price": 35.36,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BK62305",
                "quantity": 1,
                "unit_price": 157.37
              }
            ],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.9,
            "individual_parts": [
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2.2,
            "individual_parts": [
              {
                "part_code": "17211KWGB00",
                "quantity": 1,
                "unit_price": 45.53,
                "price_pending": false
              },
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1,
                "unit_price": 58.94,
                "price_pending": false
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1,
                "unit_price": 35.36,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "BIZ 125",
    "catalog_key": "biz125",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "BIZ 125 EX/ES (2025~2026)",
    "tmo_by_revision": [
      0.6,
      2,
      2.7,
      1.8,
      2.7,
      1.5,
      2.9
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.6,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 2,
        "individual_parts": [
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 2.7,
        "individual_parts": [
          {
            "part_code": "31917KPH901",
            "quantity": 1,
            "unit_price": 64.48,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15439K09C51",
            "quantity": 1,
            "unit_price": 35.36,
            "price_pending": false
          },
          {
            "part_code": "11394K1MT01",
            "quantity": 1,
            "unit_price": 58.94,
            "price_pending": false
          },
          {
            "part_code": "18291GE2920",
            "quantity": 1,
            "unit_price": 43.78,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0123BK1H305",
            "quantity": 1,
            "unit_price": 210.95
          }
        ],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 1.8,
        "individual_parts": [
          {
            "part_code": "17220K1HB50",
            "quantity": 1,
            "unit_price": 76.74,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 2.7,
        "individual_parts": [
          {
            "part_code": "31917KPH901",
            "quantity": 1,
            "unit_price": 64.48,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15439K09C51",
            "quantity": 1,
            "unit_price": 35.36,
            "price_pending": false
          },
          {
            "part_code": "11394K1MT01",
            "quantity": 1,
            "unit_price": 58.94,
            "price_pending": false
          },
          {
            "part_code": "18291GE2920",
            "quantity": 1,
            "unit_price": 43.78,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0123BK1H305",
            "quantity": 1,
            "unit_price": 210.95
          }
        ],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 1.5,
        "individual_parts": [
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 2.9,
        "individual_parts": [
          {
            "part_code": "17220K1HB50",
            "quantity": 1,
            "unit_price": 76.74,
            "price_pending": false
          },
          {
            "part_code": "31917KPH901",
            "quantity": 1,
            "unit_price": 64.48,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91356KWV000",
            "quantity": 1,
            "unit_price": 6.09,
            "price_pending": false
          },
          {
            "part_code": "12365K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "12375K1MT00",
            "quantity": 1,
            "unit_price": 4.86,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15439K09C51",
            "quantity": 1,
            "unit_price": 35.36,
            "price_pending": false
          },
          {
            "part_code": "11394K1MT01",
            "quantity": 1,
            "unit_price": 58.94,
            "price_pending": false
          },
          {
            "part_code": "18291GE2920",
            "quantity": 1,
            "unit_price": 43.78,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "BIZ 125 EX/ES (2025~2026)",
        "tmo_by_revision": [
          0.6,
          2,
          2.7,
          1.8,
          2.7,
          1.5,
          2.9
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.6,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 2,
            "individual_parts": [
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.7,
            "individual_parts": [
              {
                "part_code": "31917KPH901",
                "quantity": 1,
                "unit_price": 64.48,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1,
                "unit_price": 35.36,
                "price_pending": false
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1,
                "unit_price": 58.94,
                "price_pending": false
              },
              {
                "part_code": "18291GE2920",
                "quantity": 1,
                "unit_price": 43.78,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BK1H305",
                "quantity": 1,
                "unit_price": 210.95
              }
            ],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1.8,
            "individual_parts": [
              {
                "part_code": "17220K1HB50",
                "quantity": 1,
                "unit_price": 76.74,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 2.7,
            "individual_parts": [
              {
                "part_code": "31917KPH901",
                "quantity": 1,
                "unit_price": 64.48,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1,
                "unit_price": 35.36,
                "price_pending": false
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1,
                "unit_price": 58.94,
                "price_pending": false
              },
              {
                "part_code": "18291GE2920",
                "quantity": 1,
                "unit_price": 43.78,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BK1H305",
                "quantity": 1,
                "unit_price": 210.95
              }
            ],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 1.5,
            "individual_parts": [
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2.9,
            "individual_parts": [
              {
                "part_code": "17220K1HB50",
                "quantity": 1,
                "unit_price": 76.74,
                "price_pending": false
              },
              {
                "part_code": "31917KPH901",
                "quantity": 1,
                "unit_price": 64.48,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1,
                "unit_price": 6.09,
                "price_pending": false
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1,
                "unit_price": 4.86,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1,
                "unit_price": 35.36,
                "price_pending": false
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1,
                "unit_price": 58.94,
                "price_pending": false
              },
              {
                "part_code": "18291GE2920",
                "quantity": 1,
                "unit_price": 43.78,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "ELITE 125",
    "catalog_key": "elite125",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "ELITE 125 (2025~2027)",
    "tmo_by_revision": [
      1.3,
      2.9,
      2.8,
      3.3,
      3.2,
      2.3,
      3.8
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 1.3,
        "individual_parts": [
          {
            "part_code": "90401KWPF00",
            "quantity": 1,
            "unit_price": 12.88,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 2.9,
        "individual_parts": [
          {
            "part_code": "12391K0LD01",
            "quantity": 1,
            "unit_price": 130.99,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "90401KWPF00",
            "quantity": 1,
            "unit_price": 12.88,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 2.8,
        "individual_parts": [
          {
            "part_code": "31918K0LD01",
            "quantity": 1,
            "unit_price": 76.17,
            "price_pending": false
          },
          {
            "part_code": "12391K0LD01",
            "quantity": 1,
            "unit_price": 130.99,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91303K0LD00",
            "quantity": 1,
            "unit_price": 7.2,
            "price_pending": false
          },
          {
            "part_code": "90401KWPF00",
            "quantity": 1,
            "unit_price": 12.88,
            "price_pending": false
          },
          {
            "part_code": "11395K1JB00",
            "quantity": 1,
            "unit_price": 162.04,
            "price_pending": false
          },
          {
            "part_code": "11396K1JB00",
            "quantity": 1,
            "unit_price": 87.28,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 3.3,
        "individual_parts": [
          {
            "part_code": "17210K1JD00",
            "quantity": 1,
            "unit_price": 74.08,
            "price_pending": false
          },
          {
            "part_code": "12391K0LD01",
            "quantity": 1,
            "unit_price": 130.99,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "90401KWPF00",
            "quantity": 1,
            "unit_price": 12.88,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 3.2,
        "individual_parts": [
          {
            "part_code": "31918K0LD01",
            "quantity": 1,
            "unit_price": 76.17,
            "price_pending": false
          },
          {
            "part_code": "12391K0LD01",
            "quantity": 1,
            "unit_price": 130.99,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91303K0LD00",
            "quantity": 1,
            "unit_price": 7.2,
            "price_pending": false
          },
          {
            "part_code": "90401KWPF00",
            "quantity": 1,
            "unit_price": 12.88,
            "price_pending": false
          },
          {
            "part_code": "11395K1JB00",
            "quantity": 1,
            "unit_price": 162.04,
            "price_pending": false
          },
          {
            "part_code": "11396K1JB00",
            "quantity": 1,
            "unit_price": 87.28,
            "price_pending": false
          },
          {
            "part_code": "23100K0LDK1",
            "quantity": 1,
            "unit_price": 331.6,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 2.3,
        "individual_parts": [
          {
            "part_code": "12391K0LD01",
            "quantity": 1,
            "unit_price": 130.99,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "90401KWPF00",
            "quantity": 1,
            "unit_price": 12.88,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 3.8,
        "individual_parts": [
          {
            "part_code": "17210K1JD00",
            "quantity": 1,
            "unit_price": 74.08,
            "price_pending": false
          },
          {
            "part_code": "31918K0LD01",
            "quantity": 1,
            "unit_price": 76.17,
            "price_pending": false
          },
          {
            "part_code": "12391K0LD01",
            "quantity": 1,
            "unit_price": 130.99,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91303K0LD00",
            "quantity": 1,
            "unit_price": 7.2,
            "price_pending": false
          },
          {
            "part_code": "90401KWPF00",
            "quantity": 1,
            "unit_price": 12.88,
            "price_pending": false
          },
          {
            "part_code": "11395K1JB00",
            "quantity": 1,
            "unit_price": 162.04,
            "price_pending": false
          },
          {
            "part_code": "11396K1JB00",
            "quantity": 1,
            "unit_price": 87.28,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "ELITE 125 (2025~2027)",
        "tmo_by_revision": [
          1.3,
          2.9,
          2.8,
          3.3,
          3.2,
          2.3,
          3.8
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 1.3,
            "individual_parts": [
              {
                "part_code": "90401KWPF00",
                "quantity": 1,
                "unit_price": 12.88,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 2.9,
            "individual_parts": [
              {
                "part_code": "12391K0LD01",
                "quantity": 1,
                "unit_price": 130.99,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "90401KWPF00",
                "quantity": 1,
                "unit_price": 12.88,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.8,
            "individual_parts": [
              {
                "part_code": "31918K0LD01",
                "quantity": 1,
                "unit_price": 76.17,
                "price_pending": false
              },
              {
                "part_code": "12391K0LD01",
                "quantity": 1,
                "unit_price": 130.99,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91303K0LD00",
                "quantity": 1,
                "unit_price": 7.2,
                "price_pending": false
              },
              {
                "part_code": "90401KWPF00",
                "quantity": 1,
                "unit_price": 12.88,
                "price_pending": false
              },
              {
                "part_code": "11395K1JB00",
                "quantity": 1,
                "unit_price": 162.04,
                "price_pending": false
              },
              {
                "part_code": "11396K1JB00",
                "quantity": 1,
                "unit_price": 87.28,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 3.3,
            "individual_parts": [
              {
                "part_code": "17210K1JD00",
                "quantity": 1,
                "unit_price": 74.08,
                "price_pending": false
              },
              {
                "part_code": "12391K0LD01",
                "quantity": 1,
                "unit_price": 130.99,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "90401KWPF00",
                "quantity": 1,
                "unit_price": 12.88,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 3.2,
            "individual_parts": [
              {
                "part_code": "31918K0LD01",
                "quantity": 1,
                "unit_price": 76.17,
                "price_pending": false
              },
              {
                "part_code": "12391K0LD01",
                "quantity": 1,
                "unit_price": 130.99,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91303K0LD00",
                "quantity": 1,
                "unit_price": 7.2,
                "price_pending": false
              },
              {
                "part_code": "90401KWPF00",
                "quantity": 1,
                "unit_price": 12.88,
                "price_pending": false
              },
              {
                "part_code": "11395K1JB00",
                "quantity": 1,
                "unit_price": 162.04,
                "price_pending": false
              },
              {
                "part_code": "11396K1JB00",
                "quantity": 1,
                "unit_price": 87.28,
                "price_pending": false
              },
              {
                "part_code": "23100K0LDK1",
                "quantity": 1,
                "unit_price": 331.6,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 2.3,
            "individual_parts": [
              {
                "part_code": "12391K0LD01",
                "quantity": 1,
                "unit_price": 130.99,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "90401KWPF00",
                "quantity": 1,
                "unit_price": 12.88,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3.8,
            "individual_parts": [
              {
                "part_code": "17210K1JD00",
                "quantity": 1,
                "unit_price": 74.08,
                "price_pending": false
              },
              {
                "part_code": "31918K0LD01",
                "quantity": 1,
                "unit_price": 76.17,
                "price_pending": false
              },
              {
                "part_code": "12391K0LD01",
                "quantity": 1,
                "unit_price": 130.99,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91303K0LD00",
                "quantity": 1,
                "unit_price": 7.2,
                "price_pending": false
              },
              {
                "part_code": "90401KWPF00",
                "quantity": 1,
                "unit_price": 12.88,
                "price_pending": false
              },
              {
                "part_code": "11395K1JB00",
                "quantity": 1,
                "unit_price": 162.04,
                "price_pending": false
              },
              {
                "part_code": "11396K1JB00",
                "quantity": 1,
                "unit_price": 87.28,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "PCX 160",
    "catalog_key": "pcx160",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "PCX 160 (2023~2026)",
    "tmo_by_revision": [
      0.2,
      2.8,
      3.4,
      2.2,
      3.4,
      2.1,
      3.5
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.2,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 2.8,
        "individual_parts": [
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 3.4,
        "individual_parts": [
          {
            "part_code": "31917K0RV01",
            "quantity": 1,
            "unit_price": 73.23,
            "price_pending": false
          },
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "91303K0RV01",
            "quantity": 1,
            "unit_price": 6.2,
            "price_pending": false
          },
          {
            "part_code": "91384KRW900",
            "quantity": 2,
            "unit_price": 17.33,
            "price_pending": false
          },
          {
            "part_code": "91211KN7671",
            "quantity": 2,
            "unit_price": 52.17,
            "price_pending": false
          },
          {
            "part_code": "11395K1NV01",
            "quantity": 1,
            "unit_price": 74.33,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0904BK0R305",
            "quantity": 1,
            "unit_price": 387.51
          }
        ],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 2.2,
        "individual_parts": [
          {
            "part_code": "17210K1ZT00",
            "quantity": 1,
            "unit_price": 95.62,
            "price_pending": false
          },
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 3.4,
        "individual_parts": [
          {
            "part_code": "31917K0RV01",
            "quantity": 1,
            "unit_price": 73.23,
            "price_pending": false
          },
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "91303K0RV01",
            "quantity": 1,
            "unit_price": 6.2,
            "price_pending": false
          },
          {
            "part_code": "23100K1ZJ11",
            "quantity": 1,
            "unit_price": 346.56,
            "price_pending": false
          },
          {
            "part_code": "91384KRW900",
            "quantity": 2,
            "unit_price": 17.33,
            "price_pending": false
          },
          {
            "part_code": "91211KN7671",
            "quantity": 2,
            "unit_price": 52.17,
            "price_pending": false
          },
          {
            "part_code": "11395K1NV01",
            "quantity": 1,
            "unit_price": 74.33,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 2.1,
        "individual_parts": [
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 3.5,
        "individual_parts": [
          {
            "part_code": "17210K1ZT00",
            "quantity": 1,
            "unit_price": 95.62,
            "price_pending": false
          },
          {
            "part_code": "31917K0RV01",
            "quantity": 1,
            "unit_price": 73.23,
            "price_pending": false
          },
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "91303K0RV01",
            "quantity": 1,
            "unit_price": 6.2,
            "price_pending": false
          },
          {
            "part_code": "91384KRW900",
            "quantity": 2,
            "unit_price": 17.33,
            "price_pending": false
          },
          {
            "part_code": "91211KN7671",
            "quantity": 2,
            "unit_price": 52.17,
            "price_pending": false
          },
          {
            "part_code": "11395K1NV01",
            "quantity": 1,
            "unit_price": 74.33,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "PCX 160 (2023~2026)",
        "tmo_by_revision": [
          0.2,
          2.8,
          3.4,
          2.2,
          3.4,
          2.1,
          3.5
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.2,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 2.8,
            "individual_parts": [
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 3.4,
            "individual_parts": [
              {
                "part_code": "31917K0RV01",
                "quantity": 1,
                "unit_price": 73.23,
                "price_pending": false
              },
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "91303K0RV01",
                "quantity": 1,
                "unit_price": 6.2,
                "price_pending": false
              },
              {
                "part_code": "91384KRW900",
                "quantity": 2,
                "unit_price": 17.33,
                "price_pending": false
              },
              {
                "part_code": "91211KN7671",
                "quantity": 2,
                "unit_price": 52.17,
                "price_pending": false
              },
              {
                "part_code": "11395K1NV01",
                "quantity": 1,
                "unit_price": 74.33,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0904BK0R305",
                "quantity": 1,
                "unit_price": 387.51
              }
            ],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 2.2,
            "individual_parts": [
              {
                "part_code": "17210K1ZT00",
                "quantity": 1,
                "unit_price": 95.62,
                "price_pending": false
              },
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 3.4,
            "individual_parts": [
              {
                "part_code": "31917K0RV01",
                "quantity": 1,
                "unit_price": 73.23,
                "price_pending": false
              },
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "91303K0RV01",
                "quantity": 1,
                "unit_price": 6.2,
                "price_pending": false
              },
              {
                "part_code": "23100K1ZJ11",
                "quantity": 1,
                "unit_price": 346.56,
                "price_pending": false
              },
              {
                "part_code": "91384KRW900",
                "quantity": 2,
                "unit_price": 17.33,
                "price_pending": false
              },
              {
                "part_code": "91211KN7671",
                "quantity": 2,
                "unit_price": 52.17,
                "price_pending": false
              },
              {
                "part_code": "11395K1NV01",
                "quantity": 1,
                "unit_price": 74.33,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 2.1,
            "individual_parts": [
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3.5,
            "individual_parts": [
              {
                "part_code": "17210K1ZT00",
                "quantity": 1,
                "unit_price": 95.62,
                "price_pending": false
              },
              {
                "part_code": "31917K0RV01",
                "quantity": 1,
                "unit_price": 73.23,
                "price_pending": false
              },
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "91303K0RV01",
                "quantity": 1,
                "unit_price": 6.2,
                "price_pending": false
              },
              {
                "part_code": "91384KRW900",
                "quantity": 2,
                "unit_price": 17.33,
                "price_pending": false
              },
              {
                "part_code": "91211KN7671",
                "quantity": 2,
                "unit_price": 52.17,
                "price_pending": false
              },
              {
                "part_code": "11395K1NV01",
                "quantity": 1,
                "unit_price": 74.33,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "ADV 160",
    "catalog_key": "adv160",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "ADV 160 (2025~2026)",
    "tmo_by_revision": [
      0.4,
      2.8,
      3.8,
      2.9,
      3.8,
      2.8,
      3.9
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.4,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 2.8,
        "individual_parts": [
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 3.8,
        "individual_parts": [
          {
            "part_code": "31917K0RV01",
            "quantity": 1,
            "unit_price": 73.23,
            "price_pending": false
          },
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "91303K0RV01",
            "quantity": 1,
            "unit_price": 6.2,
            "price_pending": false
          },
          {
            "part_code": "91384KRW900",
            "quantity": 2,
            "unit_price": 17.33,
            "price_pending": false
          },
          {
            "part_code": "91211KN7671",
            "quantity": 2,
            "unit_price": 52.17,
            "price_pending": false
          },
          {
            "part_code": "11395K1ZJ11",
            "quantity": 1,
            "unit_price": 74.33,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0904BK0R305",
            "quantity": 1,
            "unit_price": 387.51
          }
        ],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 2.9,
        "individual_parts": [
          {
            "part_code": "17210K1ZT00",
            "quantity": 1,
            "unit_price": 95.62,
            "price_pending": false
          },
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 3.8,
        "individual_parts": [
          {
            "part_code": "31917K0RV01",
            "quantity": 1,
            "unit_price": 73.23,
            "price_pending": false
          },
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "91303K0RV01",
            "quantity": 1,
            "unit_price": 6.2,
            "price_pending": false
          },
          {
            "part_code": "23100K1ZJ11",
            "quantity": 1,
            "unit_price": 346.56,
            "price_pending": false
          },
          {
            "part_code": "91384KRW900",
            "quantity": 2,
            "unit_price": 17.33,
            "price_pending": false
          },
          {
            "part_code": "91211KN7671",
            "quantity": 2,
            "unit_price": 52.17,
            "price_pending": false
          },
          {
            "part_code": "11395K1ZJ11",
            "quantity": 1,
            "unit_price": 74.33,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 2.8,
        "individual_parts": [
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 3.9,
        "individual_parts": [
          {
            "part_code": "17210K1ZT00",
            "quantity": 1,
            "unit_price": 95.62,
            "price_pending": false
          },
          {
            "part_code": "31917K0RV01",
            "quantity": 1,
            "unit_price": 73.23,
            "price_pending": false
          },
          {
            "part_code": "12391K0RV01",
            "quantity": 1,
            "unit_price": 71.52,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "91303K0RV01",
            "quantity": 1,
            "unit_price": 6.2,
            "price_pending": false
          },
          {
            "part_code": "91384KRW900",
            "quantity": 2,
            "unit_price": 17.33,
            "price_pending": false
          },
          {
            "part_code": "91211KN7671",
            "quantity": 2,
            "unit_price": 52.17,
            "price_pending": false
          },
          {
            "part_code": "11395K1ZJ11",
            "quantity": 1,
            "unit_price": 74.33,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "ADV 160 (2025~2026)",
        "tmo_by_revision": [
          0.4,
          2.8,
          3.8,
          2.9,
          3.8,
          2.8,
          3.9
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.4,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 2.8,
            "individual_parts": [
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 3.8,
            "individual_parts": [
              {
                "part_code": "31917K0RV01",
                "quantity": 1,
                "unit_price": 73.23,
                "price_pending": false
              },
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "91303K0RV01",
                "quantity": 1,
                "unit_price": 6.2,
                "price_pending": false
              },
              {
                "part_code": "91384KRW900",
                "quantity": 2,
                "unit_price": 17.33,
                "price_pending": false
              },
              {
                "part_code": "91211KN7671",
                "quantity": 2,
                "unit_price": 52.17,
                "price_pending": false
              },
              {
                "part_code": "11395K1ZJ11",
                "quantity": 1,
                "unit_price": 74.33,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0904BK0R305",
                "quantity": 1,
                "unit_price": 387.51
              }
            ],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 2.9,
            "individual_parts": [
              {
                "part_code": "17210K1ZT00",
                "quantity": 1,
                "unit_price": 95.62,
                "price_pending": false
              },
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 3.8,
            "individual_parts": [
              {
                "part_code": "31917K0RV01",
                "quantity": 1,
                "unit_price": 73.23,
                "price_pending": false
              },
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "91303K0RV01",
                "quantity": 1,
                "unit_price": 6.2,
                "price_pending": false
              },
              {
                "part_code": "23100K1ZJ11",
                "quantity": 1,
                "unit_price": 346.56,
                "price_pending": false
              },
              {
                "part_code": "91384KRW900",
                "quantity": 2,
                "unit_price": 17.33,
                "price_pending": false
              },
              {
                "part_code": "91211KN7671",
                "quantity": 2,
                "unit_price": 52.17,
                "price_pending": false
              },
              {
                "part_code": "11395K1ZJ11",
                "quantity": 1,
                "unit_price": 74.33,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 2.8,
            "individual_parts": [
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3.9,
            "individual_parts": [
              {
                "part_code": "17210K1ZT00",
                "quantity": 1,
                "unit_price": 95.62,
                "price_pending": false
              },
              {
                "part_code": "31917K0RV01",
                "quantity": 1,
                "unit_price": 73.23,
                "price_pending": false
              },
              {
                "part_code": "12391K0RV01",
                "quantity": 1,
                "unit_price": 71.52,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "91303K0RV01",
                "quantity": 1,
                "unit_price": 6.2,
                "price_pending": false
              },
              {
                "part_code": "91384KRW900",
                "quantity": 2,
                "unit_price": 17.33,
                "price_pending": false
              },
              {
                "part_code": "91211KN7671",
                "quantity": 2,
                "unit_price": 52.17,
                "price_pending": false
              },
              {
                "part_code": "11395K1ZJ11",
                "quantity": 1,
                "unit_price": 74.33,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "CG 160",
    "catalog_key": "cg160",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "CG 160 TITAN (2025~2026)",
    "tmo_by_revision": [
      0.4,
      1.3,
      1.8,
      1.2,
      1.8,
      1.1,
      2
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.4,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 1.3,
        "individual_parts": [
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0123BKRE305",
            "quantity": 1,
            "unit_price": 69.47
          }
        ],
        "is_verification_only": false
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 1.8,
        "individual_parts": [
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15459K70630",
            "quantity": 1,
            "unit_price": 8.07,
            "price_pending": false
          },
          {
            "part_code": "11393KVSM21",
            "quantity": 1,
            "unit_price": 44.85,
            "price_pending": false
          },
          {
            "part_code": "18291MN5650",
            "quantity": 1,
            "unit_price": 35.64,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0123DKRE305",
            "quantity": 1,
            "unit_price": 144.76
          }
        ],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 1.2,
        "individual_parts": [
          {
            "part_code": "17211KVSF00",
            "quantity": 1,
            "unit_price": 86.14,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 1.8,
        "individual_parts": [
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15459K70630",
            "quantity": 1,
            "unit_price": 8.07,
            "price_pending": false
          },
          {
            "part_code": "11393KVSM21",
            "quantity": 1,
            "unit_price": 44.85,
            "price_pending": false
          },
          {
            "part_code": "18291MN5650",
            "quantity": 1,
            "unit_price": 35.64,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 1.1,
        "individual_parts": [
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 2,
        "individual_parts": [
          {
            "part_code": "17211KVSF00",
            "quantity": 1,
            "unit_price": 86.14,
            "price_pending": false
          },
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15459K70630",
            "quantity": 1,
            "unit_price": 8.07,
            "price_pending": false
          },
          {
            "part_code": "11393KVSM21",
            "quantity": 1,
            "unit_price": 44.85,
            "price_pending": false
          },
          {
            "part_code": "18291MN5650",
            "quantity": 1,
            "unit_price": 35.64,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "CG 160 TITAN (2025~2026)",
        "tmo_by_revision": [
          0.4,
          1.3,
          1.8,
          1.2,
          1.8,
          1.1,
          2
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.4,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 1.3,
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BKRE305",
                "quantity": 1,
                "unit_price": 69.47
              }
            ],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.8,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1,
                "unit_price": 35.64,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123DKRE305",
                "quantity": 1,
                "unit_price": 144.76
              }
            ],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1.2,
            "individual_parts": [
              {
                "part_code": "17211KVSF00",
                "quantity": 1,
                "unit_price": 86.14,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 1.8,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1,
                "unit_price": 35.64,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 1.1,
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2,
            "individual_parts": [
              {
                "part_code": "17211KVSF00",
                "quantity": 1,
                "unit_price": 86.14,
                "price_pending": false
              },
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1,
                "unit_price": 35.64,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      },
      {
        "modelo_pdf": "CG 160 FAN/START/CARGO (2025~2026)",
        "tmo_by_revision": [
          0.4,
          1.3,
          1.8,
          1.2,
          1.8,
          1.1,
          2
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.4,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 1.3,
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BKRE305",
                "quantity": 1,
                "unit_price": 69.47
              }
            ],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.8,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1,
                "unit_price": 35.64,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123DKRE305",
                "quantity": 1,
                "unit_price": 144.76
              }
            ],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1.2,
            "individual_parts": [
              {
                "part_code": "17211KVSF00",
                "quantity": 1,
                "unit_price": 86.14,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 1.8,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1,
                "unit_price": 35.64,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 1.1,
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2,
            "individual_parts": [
              {
                "part_code": "17211KVSF00",
                "quantity": 1,
                "unit_price": 86.14,
                "price_pending": false
              },
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1,
                "unit_price": 35.64,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "NXR 160 Bros",
    "catalog_key": "nxrbros160",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "NXR 160 BROS CBS/ABS (2025~2026)",
    "tmo_by_revision": [
      0.5,
      2.3,
      2.5,
      2.3,
      2.5,
      1.9,
      2.9
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.5,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 2.3,
        "individual_parts": [
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0123BKRE305",
            "quantity": 1,
            "unit_price": 69.47
          }
        ],
        "is_verification_only": false
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 2.5,
        "individual_parts": [
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "11393KVSM21",
            "quantity": 1,
            "unit_price": 44.85,
            "price_pending": false
          },
          {
            "part_code": "15459K70630",
            "quantity": 1,
            "unit_price": 8.07,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0123DKRE305",
            "quantity": 1,
            "unit_price": 144.76
          }
        ],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 2.3,
        "individual_parts": [
          {
            "part_code": "17211K1S900",
            "quantity": 1,
            "unit_price": 173.21,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 2.5,
        "individual_parts": [
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "11393KVSM21",
            "quantity": 1,
            "unit_price": 44.85,
            "price_pending": false
          },
          {
            "part_code": "15459K70630",
            "quantity": 1,
            "unit_price": 8.07,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 1.9,
        "individual_parts": [
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 2.9,
        "individual_parts": [
          {
            "part_code": "17211K1S900",
            "quantity": 1,
            "unit_price": 173.21,
            "price_pending": false
          },
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "11393KVSM21",
            "quantity": 1,
            "unit_price": 44.85,
            "price_pending": false
          },
          {
            "part_code": "15459K70630",
            "quantity": 1,
            "unit_price": 8.07,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "NXR 160 BROS CBS/ABS (2025~2026)",
        "tmo_by_revision": [
          0.5,
          2.3,
          2.5,
          2.3,
          2.5,
          1.9,
          2.9
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.5,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 2.3,
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BKRE305",
                "quantity": 1,
                "unit_price": 69.47
              }
            ],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.5,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123DKRE305",
                "quantity": 1,
                "unit_price": 144.76
              }
            ],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 2.3,
            "individual_parts": [
              {
                "part_code": "17211K1S900",
                "quantity": 1,
                "unit_price": 173.21,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 2.5,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 1.9,
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2.9,
            "individual_parts": [
              {
                "part_code": "17211K1S900",
                "quantity": 1,
                "unit_price": 173.21,
                "price_pending": false
              },
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "XRE 190",
    "catalog_key": "xre190",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "XRE 190 (2025~2026)",
    "tmo_by_revision": [
      0.5,
      2.3,
      2.5,
      2.3,
      2.5,
      1.9,
      2.9
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.5,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 2.3,
        "individual_parts": [
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0123BKRE305",
            "quantity": 1,
            "unit_price": 69.47
          }
        ],
        "is_verification_only": false
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 2.5,
        "individual_parts": [
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "11393KVSM21",
            "quantity": 1,
            "unit_price": 44.85,
            "price_pending": false
          },
          {
            "part_code": "15459K70630",
            "quantity": 1,
            "unit_price": 8.07,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0123DKRE305",
            "quantity": 1,
            "unit_price": 144.76
          }
        ],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 2.3,
        "individual_parts": [
          {
            "part_code": "17211K1S900",
            "quantity": 1,
            "unit_price": 173.21,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 2.5,
        "individual_parts": [
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "11393KVSM21",
            "quantity": 1,
            "unit_price": 44.85,
            "price_pending": false
          },
          {
            "part_code": "15459K70630",
            "quantity": 1,
            "unit_price": 8.07,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 1.9,
        "individual_parts": [
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 2.9,
        "individual_parts": [
          {
            "part_code": "17211K1S900",
            "quantity": 1,
            "unit_price": 173.21,
            "price_pending": false
          },
          {
            "part_code": "31916KRM841",
            "quantity": 1,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391KREG02",
            "quantity": 1,
            "unit_price": 32.06,
            "price_pending": false
          },
          {
            "part_code": "12395KREG00",
            "quantity": 1,
            "unit_price": 15.09,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91305KRM840",
            "quantity": 1,
            "unit_price": 17.6,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "11393KVSM21",
            "quantity": 1,
            "unit_price": 44.85,
            "price_pending": false
          },
          {
            "part_code": "15459K70630",
            "quantity": 1,
            "unit_price": 8.07,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "XRE 190 (2025~2026)",
        "tmo_by_revision": [
          0.5,
          2.3,
          2.5,
          2.3,
          2.5,
          1.9,
          2.9
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.5,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 2.3,
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BKRE305",
                "quantity": 1,
                "unit_price": 69.47
              }
            ],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.5,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123DKRE305",
                "quantity": 1,
                "unit_price": 144.76
              }
            ],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 2.3,
            "individual_parts": [
              {
                "part_code": "17211K1S900",
                "quantity": 1,
                "unit_price": 173.21,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 2.5,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 1.9,
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2.9,
            "individual_parts": [
              {
                "part_code": "17211K1S900",
                "quantity": 1,
                "unit_price": 173.21,
                "price_pending": false
              },
              {
                "part_code": "31916KRM841",
                "quantity": 1,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1,
                "unit_price": 32.06,
                "price_pending": false
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1,
                "unit_price": 15.09,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1,
                "unit_price": 17.6,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1,
                "unit_price": 44.85,
                "price_pending": false
              },
              {
                "part_code": "15459K70630",
                "quantity": 1,
                "unit_price": 8.07,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "CB 300F Twister",
    "catalog_key": "cb300ftwister",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "CB 300F TWISTER (2023~2026)",
    "tmo_by_revision": [
      0.2,
      0.3,
      3.1,
      0.4,
      3.4,
      0.3,
      3.2
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.2,
        "individual_parts": [
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.3,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 3.1,
        "individual_parts": [
          {
            "part_code": "16910KVKB22",
            "quantity": 1,
            "unit_price": 73.44,
            "price_pending": false
          },
          {
            "part_code": "12391K2KD00",
            "quantity": 1,
            "unit_price": 211.77,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          }
        ],
        "kit_parts": [
          {
            "part_code": "0904BK2K305",
            "quantity": 1,
            "unit_price": 548.32
          }
        ],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.4,
        "individual_parts": [
          {
            "part_code": "17211K2KD00",
            "quantity": 1,
            "unit_price": 193.82,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 3.4,
        "individual_parts": [
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "16910KVKB22",
            "quantity": 1,
            "unit_price": 73.44,
            "price_pending": false
          },
          {
            "part_code": "12391K2KD00",
            "quantity": 1,
            "unit_price": 211.77,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "31907KWTD21",
            "quantity": 1,
            "unit_price": 259.97,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.3,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 3.2,
        "individual_parts": [
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "16910KVKB22",
            "quantity": 1,
            "unit_price": 73.44,
            "price_pending": false
          },
          {
            "part_code": "12391K2KD00",
            "quantity": 1,
            "unit_price": 211.77,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "17211K2KD00",
            "quantity": 1,
            "unit_price": 193.82,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "CB 300F TWISTER (2023~2026)",
        "tmo_by_revision": [
          0.2,
          0.3,
          3.1,
          0.4,
          3.4,
          0.3,
          3.2
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.2,
            "individual_parts": [
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.3,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 3.1,
            "individual_parts": [
              {
                "part_code": "16910KVKB22",
                "quantity": 1,
                "unit_price": 73.44,
                "price_pending": false
              },
              {
                "part_code": "12391K2KD00",
                "quantity": 1,
                "unit_price": 211.77,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              }
            ],
            "kit_parts": [
              {
                "part_code": "0904BK2K305",
                "quantity": 1,
                "unit_price": 548.32
              }
            ],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.4,
            "individual_parts": [
              {
                "part_code": "17211K2KD00",
                "quantity": 1,
                "unit_price": 193.82,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 3.4,
            "individual_parts": [
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "16910KVKB22",
                "quantity": 1,
                "unit_price": 73.44,
                "price_pending": false
              },
              {
                "part_code": "12391K2KD00",
                "quantity": 1,
                "unit_price": 211.77,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "31907KWTD21",
                "quantity": 1,
                "unit_price": 259.97,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.3,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3.2,
            "individual_parts": [
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "16910KVKB22",
                "quantity": 1,
                "unit_price": 73.44,
                "price_pending": false
              },
              {
                "part_code": "12391K2KD00",
                "quantity": 1,
                "unit_price": 211.77,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "17211K2KD00",
                "quantity": 1,
                "unit_price": 193.82,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "Sahara 300",
    "catalog_key": "sahara300",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "XRE 300 Sahara (2024~2026)",
    "tmo_by_revision": [
      0.4,
      0.6,
      3.6,
      0.6,
      3.9,
      0.5,
      3.7
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.4,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.6,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 3.6,
        "individual_parts": [
          {
            "part_code": "16910KVKB22",
            "quantity": 1,
            "unit_price": 73.44,
            "price_pending": false
          },
          {
            "part_code": "12391K2KD00",
            "quantity": 1,
            "unit_price": 211.77,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.6,
        "individual_parts": [
          {
            "part_code": "17211K3HB00",
            "quantity": 1,
            "unit_price": 208.26,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 3.9,
        "individual_parts": [
          {
            "part_code": "16910KVKB22",
            "quantity": 1,
            "unit_price": 73.44,
            "price_pending": false
          },
          {
            "part_code": "12391K2KD00",
            "quantity": 1,
            "unit_price": 211.77,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.5,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 3.7,
        "individual_parts": [
          {
            "part_code": "16910KVKB22",
            "quantity": 1,
            "unit_price": 73.44,
            "price_pending": false
          },
          {
            "part_code": "17211K3HB00",
            "quantity": 1,
            "unit_price": 208.26,
            "price_pending": false
          },
          {
            "part_code": "12391K2KD00",
            "quantity": 1,
            "unit_price": 211.77,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "XRE 300 Sahara (2024~2026)",
        "tmo_by_revision": [
          0.4,
          0.6,
          3.6,
          0.6,
          3.9,
          0.5,
          3.7
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.4,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.6,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 3.6,
            "individual_parts": [
              {
                "part_code": "16910KVKB22",
                "quantity": 1,
                "unit_price": 73.44,
                "price_pending": false
              },
              {
                "part_code": "12391K2KD00",
                "quantity": 1,
                "unit_price": 211.77,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.6,
            "individual_parts": [
              {
                "part_code": "17211K3HB00",
                "quantity": 1,
                "unit_price": 208.26,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 3.9,
            "individual_parts": [
              {
                "part_code": "16910KVKB22",
                "quantity": 1,
                "unit_price": 73.44,
                "price_pending": false
              },
              {
                "part_code": "12391K2KD00",
                "quantity": 1,
                "unit_price": 211.77,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.5,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3.7,
            "individual_parts": [
              {
                "part_code": "16910KVKB22",
                "quantity": 1,
                "unit_price": 73.44,
                "price_pending": false
              },
              {
                "part_code": "17211K3HB00",
                "quantity": 1,
                "unit_price": 208.26,
                "price_pending": false
              },
              {
                "part_code": "12391K2KD00",
                "quantity": 1,
                "unit_price": 211.77,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "XR 300L Tornado",
    "catalog_key": "xr300ltornado",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "XR 300L Tornado (2025~2026)",
    "tmo_by_revision": [
      0.4,
      0.6,
      3.2,
      0.6,
      3.5,
      0.5,
      3.3
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.4,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.6,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 3.2,
        "individual_parts": [
          {
            "part_code": "16910KWT305",
            "quantity": 1,
            "unit_price": 114.16,
            "price_pending": false
          },
          {
            "part_code": "12391K2KD00",
            "quantity": 1,
            "unit_price": 211.77,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.6,
        "individual_parts": [
          {
            "part_code": "17211K3HB00",
            "quantity": 1,
            "unit_price": 208.26,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 3.5,
        "individual_parts": [
          {
            "part_code": "16910KWT305",
            "quantity": 1,
            "unit_price": 114.16,
            "price_pending": false
          },
          {
            "part_code": "12391K2KD00",
            "quantity": 1,
            "unit_price": 211.77,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.5,
        "individual_parts": [
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 3.3,
        "individual_parts": [
          {
            "part_code": "16910KWT305",
            "quantity": 1,
            "unit_price": 114.16,
            "price_pending": false
          },
          {
            "part_code": "17211K3HB00",
            "quantity": 1,
            "unit_price": 208.26,
            "price_pending": false
          },
          {
            "part_code": "12391K2KD00",
            "quantity": 1,
            "unit_price": 211.77,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "91303KRM840",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "90401KRMR20",
            "quantity": 1,
            "unit_price": 11.51,
            "price_pending": false
          },
          {
            "part_code": "15412HM5A10",
            "quantity": 1,
            "unit_price": 126.7,
            "price_pending": false
          },
          {
            "part_code": "91302KF0003",
            "quantity": 1,
            "unit_price": 63.95,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "XR 300L Tornado (2025~2026)",
        "tmo_by_revision": [
          0.4,
          0.6,
          3.2,
          0.6,
          3.5,
          0.5,
          3.3
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.4,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.6,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 3.2,
            "individual_parts": [
              {
                "part_code": "16910KWT305",
                "quantity": 1,
                "unit_price": 114.16,
                "price_pending": false
              },
              {
                "part_code": "12391K2KD00",
                "quantity": 1,
                "unit_price": 211.77,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.6,
            "individual_parts": [
              {
                "part_code": "17211K3HB00",
                "quantity": 1,
                "unit_price": 208.26,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 3.5,
            "individual_parts": [
              {
                "part_code": "16910KWT305",
                "quantity": 1,
                "unit_price": 114.16,
                "price_pending": false
              },
              {
                "part_code": "12391K2KD00",
                "quantity": 1,
                "unit_price": 211.77,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.5,
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3.3,
            "individual_parts": [
              {
                "part_code": "16910KWT305",
                "quantity": 1,
                "unit_price": 114.16,
                "price_pending": false
              },
              {
                "part_code": "17211K3HB00",
                "quantity": 1,
                "unit_price": 208.26,
                "price_pending": false
              },
              {
                "part_code": "12391K2KD00",
                "quantity": 1,
                "unit_price": 211.77,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1,
                "unit_price": 11.51,
                "price_pending": false
              },
              {
                "part_code": "15412HM5A10",
                "quantity": 1,
                "unit_price": 126.7,
                "price_pending": false
              },
              {
                "part_code": "91302KF0003",
                "quantity": 1,
                "unit_price": 63.95,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "FORZA 350",
    "catalog_key": "forza350",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "cadastrado_incompleto_completar",
    "recommended_image_url": "/images/motos/forza-350.png",
    "recommended_oil_config": {
      "part_code": "082332MB024",
      "quantity": 1,
      "oil_liters": 1.5,
      "oil_sale_mode": "closed_bottle_1l",
      "oil_revs": [
        1,
        3,
        5,
        7
      ],
      "optional_codes": [
        "1000 040 100"
      ]
    },
    "primary_modelo_pdf": "FORZA 350 (2022~2024)",
    "tmo_by_revision": [
      0.4,
      0.2,
      2.8,
      0.4,
      5.3,
      0.2,
      3
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.4,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.2,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 2.8,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "31917K0RV01",
            "quantity": 1,
            "unit_price": 73.23,
            "price_pending": false
          },
          {
            "part_code": "11395K1BT00",
            "quantity": 1,
            "unit_price": 74.67,
            "price_pending": false
          },
          {
            "part_code": "91301K04930",
            "quantity": 2,
            "unit_price": 14.75,
            "price_pending": false
          },
          {
            "part_code": "91211K53D01",
            "quantity": 2,
            "unit_price": 24.62,
            "price_pending": false
          },
          {
            "part_code": "91352KM1003",
            "quantity": 2,
            "unit_price": 25.74,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.4,
        "individual_parts": [
          {
            "part_code": "17210K1BU10",
            "quantity": 1,
            "unit_price": 207.75,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 5.3,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          },
          {
            "part_code": "91303377000",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "12391K1BT00",
            "quantity": 1,
            "unit_price": 82.06,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 2,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "31917K0RV01",
            "quantity": 1,
            "unit_price": 73.23,
            "price_pending": false
          },
          {
            "part_code": "91301K04930",
            "quantity": 2,
            "unit_price": 14.75,
            "price_pending": false
          },
          {
            "part_code": "91211K53D01",
            "quantity": 2,
            "unit_price": 24.62,
            "price_pending": false
          },
          {
            "part_code": "91352KM1003",
            "quantity": 2,
            "unit_price": 25.74,
            "price_pending": false
          },
          {
            "part_code": "11395K1BT00",
            "quantity": 1,
            "unit_price": 74.67,
            "price_pending": false
          },
          {
            "part_code": "90474333000",
            "quantity": 2,
            "unit_price": 35.84,
            "price_pending": false
          },
          {
            "part_code": "23100K1BT02",
            "quantity": 1,
            "unit_price": 338.76,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.2,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 3,
        "individual_parts": [
          {
            "part_code": "17210K1BU10",
            "quantity": 1,
            "unit_price": 207.75,
            "price_pending": false
          },
          {
            "part_code": "31917K0RV01",
            "quantity": 1,
            "unit_price": 73.23,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "91301K04930",
            "quantity": 2,
            "unit_price": 14.75,
            "price_pending": false
          },
          {
            "part_code": "91211K53D01",
            "quantity": 2,
            "unit_price": 24.62,
            "price_pending": false
          },
          {
            "part_code": "91352KM1003",
            "quantity": 2,
            "unit_price": 25.74,
            "price_pending": false
          },
          {
            "part_code": "11395K1BT00",
            "quantity": 1,
            "unit_price": 74.67,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "FORZA 350 (2022~2024)",
        "tmo_by_revision": [
          0.4,
          0.2,
          2.8,
          0.4,
          5.3,
          0.2,
          3
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.2,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.8,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "31917K0RV01",
                "quantity": 1,
                "unit_price": 73.23,
                "price_pending": false
              },
              {
                "part_code": "11395K1BT00",
                "quantity": 1,
                "unit_price": 74.67,
                "price_pending": false
              },
              {
                "part_code": "91301K04930",
                "quantity": 2,
                "unit_price": 14.75,
                "price_pending": false
              },
              {
                "part_code": "91211K53D01",
                "quantity": 2,
                "unit_price": 24.62,
                "price_pending": false
              },
              {
                "part_code": "91352KM1003",
                "quantity": 2,
                "unit_price": 25.74,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.4,
            "individual_parts": [
              {
                "part_code": "17210K1BU10",
                "quantity": 1,
                "unit_price": 207.75,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 5.3,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "12391K1BT00",
                "quantity": 1,
                "unit_price": 82.06,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 2,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "31917K0RV01",
                "quantity": 1,
                "unit_price": 73.23,
                "price_pending": false
              },
              {
                "part_code": "91301K04930",
                "quantity": 2,
                "unit_price": 14.75,
                "price_pending": false
              },
              {
                "part_code": "91211K53D01",
                "quantity": 2,
                "unit_price": 24.62,
                "price_pending": false
              },
              {
                "part_code": "91352KM1003",
                "quantity": 2,
                "unit_price": 25.74,
                "price_pending": false
              },
              {
                "part_code": "11395K1BT00",
                "quantity": 1,
                "unit_price": 74.67,
                "price_pending": false
              },
              {
                "part_code": "90474333000",
                "quantity": 2,
                "unit_price": 35.84,
                "price_pending": false
              },
              {
                "part_code": "23100K1BT02",
                "quantity": 1,
                "unit_price": 338.76,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.2,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3,
            "individual_parts": [
              {
                "part_code": "17210K1BU10",
                "quantity": 1,
                "unit_price": 207.75,
                "price_pending": false
              },
              {
                "part_code": "31917K0RV01",
                "quantity": 1,
                "unit_price": 73.23,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "91301K04930",
                "quantity": 2,
                "unit_price": 14.75,
                "price_pending": false
              },
              {
                "part_code": "91211K53D01",
                "quantity": 2,
                "unit_price": 24.62,
                "price_pending": false
              },
              {
                "part_code": "91352KM1003",
                "quantity": 2,
                "unit_price": 25.74,
                "price_pending": false
              },
              {
                "part_code": "11395K1BT00",
                "quantity": 1,
                "unit_price": 74.67,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "Hornet 500",
    "catalog_key": "cbhornet500",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "CB 500 Hornet (2026)",
    "tmo_by_revision": [
      0.3,
      0.2,
      1.5,
      0.5,
      3.8,
      0.2,
      1.6
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.3,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.2,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 1.5,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.5,
        "individual_parts": [
          {
            "part_code": "17211MKPJ00",
            "quantity": 1,
            "unit_price": 211.79,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 3.8,
        "individual_parts": [
          {
            "part_code": "31916KRM841",
            "quantity": 2,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391MGZJ00",
            "quantity": 1,
            "unit_price": 252.72,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 4,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.2,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 1.6,
        "individual_parts": [
          {
            "part_code": "17211MKPJ00",
            "quantity": 1,
            "unit_price": 211.79,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "CB 500F (2020~2024)",
        "tmo_by_revision": [
          0.3,
          0.2,
          1.5,
          0.9,
          4,
          0.6,
          1.7
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.3,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.2,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.5,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.9,
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1,
                "unit_price": 211.79,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 4,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 2,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391MGZJ00",
                "quantity": 1,
                "unit_price": 252.72,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.6,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 1.7,
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1,
                "unit_price": 211.79,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      },
      {
        "modelo_pdf": "CB 500 Hornet (2026)",
        "tmo_by_revision": [
          0.3,
          0.2,
          1.5,
          0.5,
          3.8,
          0.2,
          1.6
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.3,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.2,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.5,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.5,
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1,
                "unit_price": 211.79,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 3.8,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 2,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391MGZJ00",
                "quantity": 1,
                "unit_price": 252.72,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.2,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 1.6,
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1,
                "unit_price": 211.79,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "CB 500X",
    "catalog_key": "cb500x",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "CB 500X (2020~2024)",
    "tmo_by_revision": [
      0.4,
      0.2,
      1.8,
      1,
      4.7,
      0.7,
      2.2
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.4,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.2,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 1.8,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 1,
        "individual_parts": [
          {
            "part_code": "17211MKPJ00",
            "quantity": 1,
            "unit_price": 211.79,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 4.7,
        "individual_parts": [
          {
            "part_code": "31916KRM841",
            "quantity": 2,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391MGZJ00",
            "quantity": 1,
            "unit_price": 252.72,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 4,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.7,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 2.2,
        "individual_parts": [
          {
            "part_code": "17211MKPJ00",
            "quantity": 1,
            "unit_price": 211.79,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "CB 500X (2020~2024)",
        "tmo_by_revision": [
          0.4,
          0.2,
          1.8,
          1,
          4.7,
          0.7,
          2.2
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.2,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.8,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1,
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1,
                "unit_price": 211.79,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 4.7,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 2,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391MGZJ00",
                "quantity": 1,
                "unit_price": 252.72,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.7,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2.2,
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1,
                "unit_price": 211.79,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "NX 500",
    "catalog_key": "nx500",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "NX 500 (2026)",
    "tmo_by_revision": [
      0.3,
      0.2,
      1.7,
      0.5,
      4.2,
      0.2,
      1.8
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.3,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.2,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 1.7,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.5,
        "individual_parts": [
          {
            "part_code": "17211MKPJ00",
            "quantity": 1,
            "unit_price": 211.79,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 4.2,
        "individual_parts": [
          {
            "part_code": "31916KRM841",
            "quantity": 2,
            "unit_price": 50.91,
            "price_pending": false
          },
          {
            "part_code": "12391MGZJ00",
            "quantity": 1,
            "unit_price": 252.72,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 4,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.2,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 1.8,
        "individual_parts": [
          {
            "part_code": "17211MKPJ00",
            "quantity": 1,
            "unit_price": 211.79,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "NX 500 (2026)",
        "tmo_by_revision": [
          0.3,
          0.2,
          1.7,
          0.5,
          4.2,
          0.2,
          1.8
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.3,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.2,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.7,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.5,
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1,
                "unit_price": 211.79,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 4.2,
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 2,
                "unit_price": 50.91,
                "price_pending": false
              },
              {
                "part_code": "12391MGZJ00",
                "quantity": 1,
                "unit_price": 252.72,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.2,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 1.8,
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1,
                "unit_price": 211.79,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "CB 650R",
    "catalog_key": "cb650r",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "CB 650R (2026)",
    "tmo_by_revision": [
      0.7,
      0.4,
      1.3,
      0.8,
      4.4,
      0.6,
      5.8
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.7,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.4,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 1.3,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.8,
        "individual_parts": [
          {
            "part_code": "17210MKND50",
            "quantity": 1,
            "unit_price": 391.7,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 4.4,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.6,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 5.8,
        "individual_parts": [
          {
            "part_code": "17210MKND50",
            "quantity": 1,
            "unit_price": 391.7,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "12391MJED00",
            "quantity": 1,
            "unit_price": 662.45,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 4,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "CB 650R (2020~2024)",
        "tmo_by_revision": [
          0.5,
          0.1,
          1.1,
          0.6,
          4.2,
          0.5,
          5.6
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.5,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.1,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.1,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.6,
            "individual_parts": [
              {
                "part_code": "17210MKND50",
                "quantity": 1,
                "unit_price": 391.7,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 4.2,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.5,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 5.6,
            "individual_parts": [
              {
                "part_code": "17210MKND50",
                "quantity": 1,
                "unit_price": 391.7,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "12391MJED00",
                "quantity": 1,
                "unit_price": 662.45,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      },
      {
        "modelo_pdf": "CB 650R (2026)",
        "tmo_by_revision": [
          0.7,
          0.4,
          1.3,
          0.8,
          4.4,
          0.6,
          5.8
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.7,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.3,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.8,
            "individual_parts": [
              {
                "part_code": "17210MKND50",
                "quantity": 1,
                "unit_price": 391.7,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 4.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.6,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 5.8,
            "individual_parts": [
              {
                "part_code": "17210MKND50",
                "quantity": 1,
                "unit_price": 391.7,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "12391MJED00",
                "quantity": 1,
                "unit_price": 662.45,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "CB 750 Hornet",
    "catalog_key": "cbhornet750",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "CB750 Hornet (2026)",
    "tmo_by_revision": [
      0.3,
      0.3,
      1.9,
      1,
      3.5,
      0.3,
      2.6
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.3,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.3,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 1.9,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 1,
        "individual_parts": [
          {
            "part_code": "17210MLBD00",
            "quantity": 1,
            "unit_price": 487.58,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 3.5,
        "individual_parts": [
          {
            "part_code": "12229MLBD00",
            "quantity": 2,
            "unit_price": 77.66,
            "price_pending": false
          },
          {
            "part_code": "12391MLBD00",
            "quantity": 1,
            "unit_price": 251.12,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 3,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.3,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 2.6,
        "individual_parts": [
          {
            "part_code": "17210MLBD00",
            "quantity": 1,
            "unit_price": 487.58,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "CB750 Hornet (2026)",
        "tmo_by_revision": [
          0.3,
          0.3,
          1.9,
          1,
          3.5,
          0.3,
          2.6
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.3,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.3,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.9,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1,
            "individual_parts": [
              {
                "part_code": "17210MLBD00",
                "quantity": 1,
                "unit_price": 487.58,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 3.5,
            "individual_parts": [
              {
                "part_code": "12229MLBD00",
                "quantity": 2,
                "unit_price": 77.66,
                "price_pending": false
              },
              {
                "part_code": "12391MLBD00",
                "quantity": 1,
                "unit_price": 251.12,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.3,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2.6,
            "individual_parts": [
              {
                "part_code": "17210MLBD00",
                "quantity": 1,
                "unit_price": 487.58,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "CBR 650R",
    "catalog_key": "cbr650r",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "faltante_cadastrar",
    "recommended_image_url": "/images/motos/cbr-650r.png",
    "recommended_oil_config": {
      "part_code": "08233M99200",
      "quantity": 3000,
      "oil_liters": 3,
      "oil_sale_mode": "exact",
      "oil_revs": [
        1,
        3,
        5,
        7
      ],
      "optional_codes": [
        "06155LUB015",
        "1000 040 100"
      ]
    },
    "primary_modelo_pdf": "CBR 650R (2020~2024)",
    "tmo_by_revision": [
      0.5,
      0.1,
      1.1,
      0.6,
      4.8,
      0.5,
      5.8
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.5,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.1,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 1.1,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.6,
        "individual_parts": [
          {
            "part_code": "17210MKND50",
            "quantity": 1,
            "unit_price": 391.7,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 4.8,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.5,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 5.8,
        "individual_parts": [
          {
            "part_code": "17210MKND50",
            "quantity": 1,
            "unit_price": 391.7,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "12391MJED00",
            "quantity": 1,
            "unit_price": 662.45,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 4,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "CBR 650R (2020~2024)",
        "tmo_by_revision": [
          0.5,
          0.1,
          1.1,
          0.6,
          4.8,
          0.5,
          5.8
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.5,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.1,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.1,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.6,
            "individual_parts": [
              {
                "part_code": "17210MKND50",
                "quantity": 1,
                "unit_price": 391.7,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 4.8,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.5,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 5.8,
            "individual_parts": [
              {
                "part_code": "17210MKND50",
                "quantity": 1,
                "unit_price": 391.7,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "12391MJED00",
                "quantity": 1,
                "unit_price": 662.45,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "NC 750X",
    "catalog_key": "nc750x",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "NC 750X (2026)",
    "tmo_by_revision": [
      0.4,
      0.4,
      2.4,
      0.8,
      5,
      0.4,
      3
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.4,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.4,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 2.4,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.8,
        "individual_parts": [
          {
            "part_code": "17210MKTD00",
            "quantity": 1,
            "unit_price": 585.39,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 5,
        "individual_parts": [
          {
            "part_code": "12391MGSD30",
            "quantity": 1,
            "unit_price": 257.64,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 3,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91344K64NN2",
            "quantity": 1,
            "unit_price": 25.72,
            "price_pending": false
          },
          {
            "part_code": "91303377000",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.4,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 3,
        "individual_parts": [
          {
            "part_code": "17210MKTD00",
            "quantity": 1,
            "unit_price": 585.39,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "NC 750X (2022~2025)",
        "tmo_by_revision": [
          0.3,
          0.4,
          2.4,
          1,
          5.2,
          0.2,
          3.3
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.3,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 5.2,
            "individual_parts": [
              {
                "part_code": "12391MGSD30",
                "quantity": 1,
                "unit_price": 257.64,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91303KPS730",
                "quantity": 1,
                "unit_price": 11.4,
                "price_pending": false
              },
              {
                "part_code": "91344PC9004",
                "quantity": 1,
                "unit_price": 26.38,
                "price_pending": false
              },
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.2,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3.3,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      },
      {
        "modelo_pdf": "NC 750X (2026)",
        "tmo_by_revision": [
          0.4,
          0.4,
          2.4,
          0.8,
          5,
          0.4,
          3
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.8,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 5,
            "individual_parts": [
              {
                "part_code": "12391MGSD30",
                "quantity": 1,
                "unit_price": 257.64,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91344K64NN2",
                "quantity": 1,
                "unit_price": 25.72,
                "price_pending": false
              },
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "NC 750X DCT",
    "catalog_key": "nc750xdct",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "NC 750X DCT (2026)",
    "tmo_by_revision": [
      0.5,
      0.4,
      2.4,
      0.8,
      5.1,
      0.4,
      3
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.5,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          },
          {
            "part_code": "15412MGSD21",
            "quantity": 1,
            "unit_price": 177.25,
            "price_pending": false
          },
          {
            "part_code": "91302K0G911",
            "quantity": 1,
            "unit_price": 35.23,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.4,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 2.4,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.8,
        "individual_parts": [
          {
            "part_code": "17210MKTD00",
            "quantity": 1,
            "unit_price": 585.39,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 5.1,
        "individual_parts": [
          {
            "part_code": "12391MGSD30",
            "quantity": 1,
            "unit_price": 257.64,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 3,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91344K64NN2",
            "quantity": 1,
            "unit_price": 25.72,
            "price_pending": false
          },
          {
            "part_code": "91303377000",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          },
          {
            "part_code": "15412MGSD21",
            "quantity": 1,
            "unit_price": 177.25,
            "price_pending": false
          },
          {
            "part_code": "91302K0G911",
            "quantity": 1,
            "unit_price": 35.23,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.4,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 3,
        "individual_parts": [
          {
            "part_code": "17210MKTD00",
            "quantity": 1,
            "unit_price": 585.39,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "NC 750X DCT (2022~2025)",
        "tmo_by_revision": [
          0.4,
          0.4,
          2.4,
          1,
          5.4,
          0.2,
          3.3
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1,
                "unit_price": 40.49,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 5.4,
            "individual_parts": [
              {
                "part_code": "12391MGSD30",
                "quantity": 1,
                "unit_price": 257.64,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91303KPS730",
                "quantity": 1,
                "unit_price": 11.4,
                "price_pending": false
              },
              {
                "part_code": "91344PC9004",
                "quantity": 1,
                "unit_price": 26.38,
                "price_pending": false
              },
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1,
                "unit_price": 40.49,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.2,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3.3,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      },
      {
        "modelo_pdf": "NC 750X DCT (2026)",
        "tmo_by_revision": [
          0.5,
          0.4,
          2.4,
          0.8,
          5.1,
          0.4,
          3
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.5,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1,
                "unit_price": 35.23,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.8,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 5.1,
            "individual_parts": [
              {
                "part_code": "12391MGSD30",
                "quantity": 1,
                "unit_price": 257.64,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91344K64NN2",
                "quantity": 1,
                "unit_price": 25.72,
                "price_pending": false
              },
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1,
                "unit_price": 35.23,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "XL 750 Transalp",
    "catalog_key": "xl750transalp",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "XL 750 Transalp (2026)",
    "tmo_by_revision": [
      0.3,
      0.3,
      2.1,
      1,
      3.7,
      0.3,
      2.8
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.3,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.3,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 2.1,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 1,
        "individual_parts": [
          {
            "part_code": "17210MLBD00",
            "quantity": 1,
            "unit_price": 487.58,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 3.7,
        "individual_parts": [
          {
            "part_code": "12229MLBD00",
            "quantity": 2,
            "unit_price": 77.66,
            "price_pending": false
          },
          {
            "part_code": "12391MLBD00",
            "quantity": 1,
            "unit_price": 251.12,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 3,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.3,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 2.8,
        "individual_parts": [
          {
            "part_code": "17210MLBD00",
            "quantity": 1,
            "unit_price": 487.58,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "XL 750 Transalp (2026)",
        "tmo_by_revision": [
          0.3,
          0.3,
          2.1,
          1,
          3.7,
          0.3,
          2.8
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.3,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.3,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.1,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1,
            "individual_parts": [
              {
                "part_code": "17210MLBD00",
                "quantity": 1,
                "unit_price": 487.58,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 3.7,
            "individual_parts": [
              {
                "part_code": "12229MLBD00",
                "quantity": 2,
                "unit_price": 77.66,
                "price_pending": false
              },
              {
                "part_code": "12391MLBD00",
                "quantity": 1,
                "unit_price": 251.12,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.3,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2.8,
            "individual_parts": [
              {
                "part_code": "17210MLBD00",
                "quantity": 1,
                "unit_price": 487.58,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "X-ADV",
    "catalog_key": "xadv",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "faltante_cadastrar",
    "recommended_image_url": "/images/motos/x-adv.png",
    "recommended_oil_config": {
      "part_code": "08233M99200",
      "quantity": 3600,
      "oil_liters": 3.6,
      "oil_sale_mode": "exact",
      "oil_revs": [
        1,
        3,
        5,
        7
      ],
      "optional_codes": [
        "06155LUB015",
        "1000 040 100"
      ]
    },
    "primary_modelo_pdf": "X-ADV (2022~2025)",
    "tmo_by_revision": [
      0.7,
      0.4,
      3.7,
      0.7,
      4.6,
      0.4,
      4
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.7,
        "individual_parts": [
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "91302PA9003",
            "quantity": 1,
            "unit_price": 40.49,
            "price_pending": false
          },
          {
            "part_code": "15412MGSD01",
            "quantity": 1,
            "unit_price": null,
            "price_pending": true
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.4,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 3.7,
        "individual_parts": [
          {
            "part_code": "90545KF0000",
            "quantity": 1,
            "unit_price": 13.29,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.7,
        "individual_parts": [
          {
            "part_code": "17210MKTD00",
            "quantity": 1,
            "unit_price": 585.39,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 4.6,
        "individual_parts": [
          {
            "part_code": "91303KK3930",
            "quantity": 1,
            "unit_price": null,
            "price_pending": true
          },
          {
            "part_code": "91303377000",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91344PC9004",
            "quantity": 1,
            "unit_price": 26.38,
            "price_pending": false
          },
          {
            "part_code": "12391MGSD30",
            "quantity": 1,
            "unit_price": 257.64,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 3,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "91302PA9003",
            "quantity": 1,
            "unit_price": 40.49,
            "price_pending": false
          },
          {
            "part_code": "15412MGSD01",
            "quantity": 1,
            "unit_price": null,
            "price_pending": true
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.4,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 4,
        "individual_parts": [
          {
            "part_code": "17210MKTD00",
            "quantity": 1,
            "unit_price": 585.39,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "X-ADV (2022~2025)",
        "tmo_by_revision": [
          0.7,
          0.4,
          3.7,
          0.7,
          4.6,
          0.4,
          4
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.7,
            "individual_parts": [
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1,
                "unit_price": 40.49,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD01",
                "quantity": 1,
                "unit_price": null,
                "price_pending": true
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 3.7,
            "individual_parts": [
              {
                "part_code": "90545KF0000",
                "quantity": 1,
                "unit_price": 13.29,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.7,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 4.6,
            "individual_parts": [
              {
                "part_code": "91303KK3930",
                "quantity": 1,
                "unit_price": null,
                "price_pending": true
              },
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91344PC9004",
                "quantity": 1,
                "unit_price": 26.38,
                "price_pending": false
              },
              {
                "part_code": "12391MGSD30",
                "quantity": 1,
                "unit_price": 257.64,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1,
                "unit_price": 40.49,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD01",
                "quantity": 1,
                "unit_price": null,
                "price_pending": true
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 4,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      },
      {
        "modelo_pdf": "X-ADV (2026)",
        "tmo_by_revision": [
          0.6,
          0.5,
          3.4,
          0.7,
          4.5,
          0.4,
          3.8
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.6,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1,
                "unit_price": 35.23,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.5,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 3.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.7,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 4.5,
            "individual_parts": [
              {
                "part_code": "12391MGSD30",
                "quantity": 1,
                "unit_price": 257.64,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91344K64NN2",
                "quantity": 1,
                "unit_price": 25.72,
                "price_pending": false
              },
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1,
                "unit_price": 35.23,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3.8,
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1,
                "unit_price": 585.39,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "CB 1000R/Black Edition",
    "catalog_key": "cb1000r",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "faltante_cadastrar",
    "recommended_image_url": "/images/motos/cb-1000r-black-edition.png",
    "recommended_oil_config": {
      "part_code": "08233M99200",
      "quantity": 3500,
      "oil_liters": 3.5,
      "oil_sale_mode": "exact",
      "oil_revs": [
        1,
        3,
        5,
        7
      ],
      "optional_codes": [
        "06155LUB015",
        "1000 040 100"
      ]
    },
    "primary_modelo_pdf": "CB 1000R/CB 1000R BLACK ED (2022~2024)",
    "tmo_by_revision": [
      0.6,
      0.5,
      1.9,
      0.7,
      4.1,
      0.4,
      4.5
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.6,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.5,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 1.9,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 0.7,
        "individual_parts": [
          {
            "part_code": "17210MKJD00",
            "quantity": 1,
            "unit_price": 662.66,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 4.1,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.4,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 4.5,
        "individual_parts": [
          {
            "part_code": "17210MKJD00",
            "quantity": 1,
            "unit_price": 662.66,
            "price_pending": false
          },
          {
            "part_code": "90442397000",
            "quantity": 1,
            "unit_price": 16.78,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "12391MCJ000",
            "quantity": 1,
            "unit_price": 1215.63,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 4,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "CB 1000R/CB 1000R BLACK ED (2022~2024)",
        "tmo_by_revision": [
          0.6,
          0.5,
          1.9,
          0.7,
          4.1,
          0.4,
          4.5
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.6,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.5,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.9,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.7,
            "individual_parts": [
              {
                "part_code": "17210MKJD00",
                "quantity": 1,
                "unit_price": 662.66,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 4.1,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 4.5,
            "individual_parts": [
              {
                "part_code": "17210MKJD00",
                "quantity": 1,
                "unit_price": 662.66,
                "price_pending": false
              },
              {
                "part_code": "90442397000",
                "quantity": 1,
                "unit_price": 16.78,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "12391MCJ000",
                "quantity": 1,
                "unit_price": 1215.63,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "CRF 1100L Africa Twin",
    "catalog_key": "crf1100africatwin",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "CRF 1100A/A4 MT (2021~2024)",
    "tmo_by_revision": [
      0.9,
      0.6,
      2.4,
      1,
      9.4,
      0.4,
      2.9
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.9,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 2,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.6,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 2.4,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 2,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 1,
        "individual_parts": [
          {
            "part_code": "17210MKSE00",
            "quantity": 2,
            "unit_price": 568.06,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 9.4,
        "individual_parts": [
          {
            "part_code": "12391HL4000",
            "quantity": 1,
            "unit_price": 410.54,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 3,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91303377000",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91356425005",
            "quantity": 1,
            "unit_price": 28.18,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 2,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          },
          {
            "part_code": "12229HL4000",
            "quantity": 2,
            "unit_price": 65.34,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.4,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 2.9,
        "individual_parts": [
          {
            "part_code": "17210MKSE00",
            "quantity": 2,
            "unit_price": 568.06,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 2,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "CRF 1100A/A4 MT (2021~2024)",
        "tmo_by_revision": [
          0.9,
          0.6,
          2.4,
          1,
          9.4,
          0.4,
          2.9
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.9,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.6,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1,
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2,
                "unit_price": 568.06,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 9.4,
            "individual_parts": [
              {
                "part_code": "12391HL4000",
                "quantity": 1,
                "unit_price": 410.54,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91356425005",
                "quantity": 1,
                "unit_price": 28.18,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "12229HL4000",
                "quantity": 2,
                "unit_price": 65.34,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2.9,
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2,
                "unit_price": 568.06,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      },
      {
        "modelo_pdf": "CRF1100 MT (2026)",
        "tmo_by_revision": [
          0.5,
          0.4,
          1.7,
          0.8,
          8.2,
          0.3,
          4.1
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.5,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.7,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.8,
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2,
                "unit_price": 568.06,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 8.2,
            "individual_parts": [
              {
                "part_code": "12229HL4000",
                "quantity": 2,
                "unit_price": 65.34,
                "price_pending": false
              },
              {
                "part_code": "12391HL4000",
                "quantity": 1,
                "unit_price": 410.54,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91356425005",
                "quantity": 1,
                "unit_price": 28.18,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.3,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 4.1,
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2,
                "unit_price": 568.06,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "CRF 1100L Africa Twin DCT",
    "catalog_key": "crf1100africatwindct",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "ja_cadastrado",
    "recommended_image_url": null,
    "recommended_oil_config": null,
    "primary_modelo_pdf": "CRF 1100D/D4 DCT (2021~2024)",
    "tmo_by_revision": [
      0.9,
      0.6,
      2.4,
      1,
      9.4,
      0.4,
      2.9
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.9,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 2,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          },
          {
            "part_code": "15412MGSD21",
            "quantity": 1,
            "unit_price": 177.25,
            "price_pending": false
          },
          {
            "part_code": "91302PA9003",
            "quantity": 1,
            "unit_price": 40.49,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.6,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 2.4,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 2,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 1,
        "individual_parts": [
          {
            "part_code": "17210MKSE00",
            "quantity": 2,
            "unit_price": 568.06,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 9.4,
        "individual_parts": [
          {
            "part_code": "91303377000",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "91356425005",
            "quantity": 1,
            "unit_price": 28.18,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 3,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "12391HL4000",
            "quantity": 1,
            "unit_price": 410.54,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 2,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          },
          {
            "part_code": "12229HL4000",
            "quantity": 2,
            "unit_price": 65.34,
            "price_pending": false
          },
          {
            "part_code": "15412MGSD21",
            "quantity": 1,
            "unit_price": 177.25,
            "price_pending": false
          },
          {
            "part_code": "91302PA9003",
            "quantity": 1,
            "unit_price": 40.49,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.4,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 2.9,
        "individual_parts": [
          {
            "part_code": "17210MKSE00",
            "quantity": 2,
            "unit_price": 568.06,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 2,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "CRF 1100D/D4 DCT (2021~2024)",
        "tmo_by_revision": [
          0.9,
          0.6,
          2.4,
          1,
          9.4,
          0.4,
          2.9
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.9,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1,
                "unit_price": 40.49,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.6,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 2.4,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1,
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2,
                "unit_price": 568.06,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 9.4,
            "individual_parts": [
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91356425005",
                "quantity": 1,
                "unit_price": 28.18,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "12391HL4000",
                "quantity": 1,
                "unit_price": 410.54,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "12229HL4000",
                "quantity": 2,
                "unit_price": 65.34,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1,
                "unit_price": 40.49,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 2.9,
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2,
                "unit_price": 568.06,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      },
      {
        "modelo_pdf": "CRF1100 DCT/DCT AS (2026)",
        "tmo_by_revision": [
          0.6,
          0.4,
          1.8,
          0.8,
          8.4,
          0.3,
          4.2
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.6,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1,
                "unit_price": 35.23,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.4,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.8,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 0.8,
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2,
                "unit_price": 568.06,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 8.4,
            "individual_parts": [
              {
                "part_code": "12229HL4000",
                "quantity": 2,
                "unit_price": 65.34,
                "price_pending": false
              },
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91356425005",
                "quantity": 1,
                "unit_price": 28.18,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "12391HL4000",
                "quantity": 1,
                "unit_price": 410.54,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1,
                "unit_price": 35.23,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.3,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 4.2,
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2,
                "unit_price": 568.06,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 2,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "CBR 1000 RR-R Fireblade SP",
    "catalog_key": "cbr1000rrr",
    "segment_slug": "cub_scooter",
    "segment_label": "Street",
    "status_site": "faltante_cadastrar",
    "recommended_image_url": "/images/motos/cbr-1000-rr-r-fireblade-sp.png",
    "recommended_oil_config": {
      "part_code": "08233M99200",
      "quantity": 3500,
      "oil_liters": 3.5,
      "oil_sale_mode": "exact",
      "oil_revs": [
        1,
        3,
        5,
        7
      ],
      "optional_codes": [
        "06155LUB015",
        "1000 040 100"
      ]
    },
    "primary_modelo_pdf": "CBR 1000 RR-R FIREBLADE SP (2026)",
    "tmo_by_revision": [
      1,
      0.3,
      1.8,
      1.5,
      9.5,
      0.2,
      3.1
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 1,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.3,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 1.8,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 1.5,
        "individual_parts": [
          {
            "part_code": "17210MKRGH0",
            "quantity": 1,
            "unit_price": 649.96,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 9.5,
        "individual_parts": [
          {
            "part_code": "12391MKRD10",
            "quantity": 1,
            "unit_price": 1113.28,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 4,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "91356425005",
            "quantity": 1,
            "unit_price": 28.18,
            "price_pending": false
          },
          {
            "part_code": "91303377000",
            "quantity": 1,
            "unit_price": 6.25,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.2,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 3.1,
        "individual_parts": [
          {
            "part_code": "17210MKRGH0",
            "quantity": 1,
            "unit_price": 649.96,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 1,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "CBR 1000 RR-R FIREBLADE SP (2022~2024)",
        "tmo_by_revision": [
          0.9,
          0.3,
          1.9,
          1.5,
          9.6,
          0.8,
          3.2
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.9,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.3,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.9,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1.5,
            "individual_parts": [
              {
                "part_code": "17210MKRG20",
                "quantity": 1,
                "unit_price": 649.96,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 9.6,
            "individual_parts": [
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "91356425005",
                "quantity": 1,
                "unit_price": 28.18,
                "price_pending": false
              },
              {
                "part_code": "12391MKRD10",
                "quantity": 1,
                "unit_price": 1113.28,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.8,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3.2,
            "individual_parts": [
              {
                "part_code": "17210MKRG20",
                "quantity": 1,
                "unit_price": 649.96,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      },
      {
        "modelo_pdf": "CBR 1000 RR-R FIREBLADE SP (2026)",
        "tmo_by_revision": [
          1,
          0.3,
          1.8,
          1.5,
          9.5,
          0.2,
          3.1
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 1,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.3,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 1.8,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1.5,
            "individual_parts": [
              {
                "part_code": "17210MKRGH0",
                "quantity": 1,
                "unit_price": 649.96,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 9.5,
            "individual_parts": [
              {
                "part_code": "12391MKRD10",
                "quantity": 1,
                "unit_price": 1113.28,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "91356425005",
                "quantity": 1,
                "unit_price": 28.18,
                "price_pending": false
              },
              {
                "part_code": "91303377000",
                "quantity": 1,
                "unit_price": 6.25,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.2,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 3.1,
            "individual_parts": [
              {
                "part_code": "17210MKRGH0",
                "quantity": 1,
                "unit_price": 649.96,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 1,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  },
  {
    "csv_name": "GL 1800 Gold Wing",
    "catalog_key": "gl1800goldwing",
    "segment_slug": "street_trail",
    "segment_label": "Adventure",
    "status_site": "faltante_cadastrar",
    "recommended_image_url": "/images/motos/gl-1800-gold-wing.png",
    "recommended_oil_config": {
      "part_code": "08233M99200",
      "quantity": 4400,
      "oil_liters": 4.4,
      "oil_sale_mode": "exact",
      "oil_revs": [
        1,
        3,
        5,
        7
      ],
      "optional_codes": [
        "1000 040 100"
      ]
    },
    "primary_modelo_pdf": "GL1800DA (2019~2025)",
    "tmo_by_revision": [
      0.8,
      0.6,
      4.5,
      1.8,
      10.2,
      0.8,
      6.8
    ],
    "revisions": {
      "1": {
        "revision_number": 1,
        "km": "1.000",
        "tmo": 0.8,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 3,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          },
          {
            "part_code": "15412MGSD21",
            "quantity": 1,
            "unit_price": 177.25,
            "price_pending": false
          },
          {
            "part_code": "91302PA9003",
            "quantity": 1,
            "unit_price": 40.49,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "2": {
        "revision_number": 2,
        "km": "6.000",
        "tmo": 0.6,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "3": {
        "revision_number": 3,
        "km": "12.000",
        "tmo": 4.5,
        "individual_parts": [
          {
            "part_code": "9410912000",
            "quantity": 3,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "4": {
        "revision_number": 4,
        "km": "18.000",
        "tmo": 1.8,
        "individual_parts": [
          {
            "part_code": "17210MKCA00",
            "quantity": 1,
            "unit_price": 1038.75,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "5": {
        "revision_number": 5,
        "km": "24.000",
        "tmo": 10.2,
        "individual_parts": [
          {
            "part_code": "31917MKCA01",
            "quantity": 6,
            "unit_price": 265.57,
            "price_pending": false
          },
          {
            "part_code": "91301ML7003",
            "quantity": 1,
            "unit_price": 33.47,
            "price_pending": false
          },
          {
            "part_code": "12491MKCA00",
            "quantity": 1,
            "unit_price": 1025.98,
            "price_pending": false
          },
          {
            "part_code": "12391MKCA00",
            "quantity": 1,
            "unit_price": 1025.98,
            "price_pending": false
          },
          {
            "part_code": "90442397000",
            "quantity": 2,
            "unit_price": 16.78,
            "price_pending": false
          },
          {
            "part_code": "90543MV9670",
            "quantity": 12,
            "unit_price": 12.61,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 3,
            "unit_price": 4.54,
            "price_pending": false
          },
          {
            "part_code": "15410MFJD02",
            "quantity": 1,
            "unit_price": 276.84,
            "price_pending": false
          },
          {
            "part_code": "15412MGSD21",
            "quantity": 1,
            "unit_price": 177.25,
            "price_pending": false
          },
          {
            "part_code": "91302PA9003",
            "quantity": 1,
            "unit_price": 40.49,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      },
      "6": {
        "revision_number": 6,
        "km": "30.000",
        "tmo": 0.8,
        "individual_parts": [],
        "kit_parts": [],
        "is_verification_only": true
      },
      "7": {
        "revision_number": 7,
        "km": "36.000",
        "tmo": 6.8,
        "individual_parts": [
          {
            "part_code": "17210MKCA00",
            "quantity": 1,
            "unit_price": 1038.75,
            "price_pending": false
          },
          {
            "part_code": "9410912000",
            "quantity": 3,
            "unit_price": 4.54,
            "price_pending": false
          }
        ],
        "kit_parts": [],
        "is_verification_only": false
      }
    },
    "variants": [
      {
        "modelo_pdf": "GL1800DA (2019~2025)",
        "tmo_by_revision": [
          0.8,
          0.6,
          4.5,
          1.8,
          10.2,
          0.8,
          6.8
        ],
        "revisions": {
          "1": {
            "revision_number": 1,
            "km": "1.000",
            "tmo": 0.8,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 3,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1,
                "unit_price": 40.49,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "2": {
            "revision_number": 2,
            "km": "6.000",
            "tmo": 0.6,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "3": {
            "revision_number": 3,
            "km": "12.000",
            "tmo": 4.5,
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 3,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "4": {
            "revision_number": 4,
            "km": "18.000",
            "tmo": 1.8,
            "individual_parts": [
              {
                "part_code": "17210MKCA00",
                "quantity": 1,
                "unit_price": 1038.75,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "5": {
            "revision_number": 5,
            "km": "24.000",
            "tmo": 10.2,
            "individual_parts": [
              {
                "part_code": "31917MKCA01",
                "quantity": 6,
                "unit_price": 265.57,
                "price_pending": false
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1,
                "unit_price": 33.47,
                "price_pending": false
              },
              {
                "part_code": "12491MKCA00",
                "quantity": 1,
                "unit_price": 1025.98,
                "price_pending": false
              },
              {
                "part_code": "12391MKCA00",
                "quantity": 1,
                "unit_price": 1025.98,
                "price_pending": false
              },
              {
                "part_code": "90442397000",
                "quantity": 2,
                "unit_price": 16.78,
                "price_pending": false
              },
              {
                "part_code": "90543MV9670",
                "quantity": 12,
                "unit_price": 12.61,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 3,
                "unit_price": 4.54,
                "price_pending": false
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1,
                "unit_price": 276.84,
                "price_pending": false
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1,
                "unit_price": 177.25,
                "price_pending": false
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1,
                "unit_price": 40.49,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          },
          "6": {
            "revision_number": 6,
            "km": "30.000",
            "tmo": 0.8,
            "individual_parts": [],
            "kit_parts": [],
            "is_verification_only": true
          },
          "7": {
            "revision_number": 7,
            "km": "36.000",
            "tmo": 6.8,
            "individual_parts": [
              {
                "part_code": "17210MKCA00",
                "quantity": 1,
                "unit_price": 1038.75,
                "price_pending": false
              },
              {
                "part_code": "9410912000",
                "quantity": 3,
                "unit_price": 4.54,
                "price_pending": false
              }
            ],
            "kit_parts": [],
            "is_verification_only": false
          }
        }
      }
    ]
  }
];
