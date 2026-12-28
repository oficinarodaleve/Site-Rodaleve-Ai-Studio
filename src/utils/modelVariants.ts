// Auto-generated lightweight client lookup for multi-year/version Honda model variants (no server imports)
import { MotoModel, Part, RevisionPart } from "../types";
import { ComputedRevisionSummary, computeModelRevision, isEngineOilPart, isKitPart, normalizeRevisionPartCodeKey } from "./pricing";

export interface ClientModelVariantRevision {
  individual_parts: Array<{ part_code: string; quantity: number }>;
  kit_parts: Array<{ part_code: string; quantity: number }>;
}

export interface ClientModelVariant {
  modelo_pdf: string;
  tmo_by_revision: number[];
  revisions: Record<number, ClientModelVariantRevision>;
}

export interface ClientModelVariantsGroup {
  catalog_key: string;
  primary_modelo_pdf: string;
  variants: ClientModelVariant[];
}

export const CLIENT_MULTI_VARIANT_MODELS: readonly ClientModelVariantsGroup[] = [
  {
    "catalog_key": "pop110i",
    "primary_modelo_pdf": "POP110i (2025~2026)",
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
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BK62305",
                "quantity": 1
              }
            ]
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17211KWGB00",
                "quantity": 1
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BK62305",
                "quantity": 1
              }
            ]
          },
          "6": {
            "individual_parts": [
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17211KWGB00",
                "quantity": 1
              },
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1
              }
            ],
            "kit_parts": []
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
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BK62305",
                "quantity": 1
              }
            ]
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17211KWGB00",
                "quantity": 1
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BK62305",
                "quantity": 1
              }
            ]
          },
          "6": {
            "individual_parts": [
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17211KWGB00",
                "quantity": 1
              },
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12365K1MT00",
                "quantity": 1
              },
              {
                "part_code": "12375K1MT00",
                "quantity": 1
              },
              {
                "part_code": "91356KWV000",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "11394K1MT01",
                "quantity": 1
              },
              {
                "part_code": "15439K09C51",
                "quantity": 1
              }
            ],
            "kit_parts": []
          }
        }
      }
    ]
  },
  {
    "catalog_key": "cg160",
    "primary_modelo_pdf": "CG 160 TITAN (2025~2026)",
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
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BKRE305",
                "quantity": 1
              }
            ]
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "15459K70630",
                "quantity": 1
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123DKRE305",
                "quantity": 1
              }
            ]
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17211KVSF00",
                "quantity": 1
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "15459K70630",
                "quantity": 1
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17211KVSF00",
                "quantity": 1
              },
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "15459K70630",
                "quantity": 1
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1
              }
            ],
            "kit_parts": []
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
            "individual_parts": [
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123BKRE305",
                "quantity": 1
              }
            ]
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "15459K70630",
                "quantity": 1
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1
              }
            ],
            "kit_parts": [
              {
                "part_code": "0123DKRE305",
                "quantity": 1
              }
            ]
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17211KVSF00",
                "quantity": 1
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "15459K70630",
                "quantity": 1
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17211KVSF00",
                "quantity": 1
              },
              {
                "part_code": "31916KRM841",
                "quantity": 1
              },
              {
                "part_code": "12391KREG02",
                "quantity": 1
              },
              {
                "part_code": "12395KREG00",
                "quantity": 1
              },
              {
                "part_code": "91303KRM840",
                "quantity": 1
              },
              {
                "part_code": "91305KRM840",
                "quantity": 1
              },
              {
                "part_code": "90401KRMR20",
                "quantity": 1
              },
              {
                "part_code": "15459K70630",
                "quantity": 1
              },
              {
                "part_code": "11393KVSM21",
                "quantity": 1
              },
              {
                "part_code": "18291MN5650",
                "quantity": 1
              }
            ],
            "kit_parts": []
          }
        }
      }
    ]
  },
  {
    "catalog_key": "cbhornet500",
    "primary_modelo_pdf": "CB 500 Hornet (2026)",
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 2
              },
              {
                "part_code": "12391MGZJ00",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "31916KRM841",
                "quantity": 2
              },
              {
                "part_code": "12391MGZJ00",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17211MKPJ00",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          }
        }
      }
    ]
  },
  {
    "catalog_key": "cb650r",
    "primary_modelo_pdf": "CB 650R (2026)",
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKND50",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKND50",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "12391MJED00",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1
              }
            ],
            "kit_parts": []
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKND50",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKND50",
                "quantity": 1
              },
              {
                "part_code": "91301ML7003",
                "quantity": 1
              },
              {
                "part_code": "12391MJED00",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          }
        }
      }
    ]
  },
  {
    "catalog_key": "nc750x",
    "primary_modelo_pdf": "NC 750X (2026)",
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "12391MGSD30",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3
              },
              {
                "part_code": "91303KPS730",
                "quantity": 1
              },
              {
                "part_code": "91344PC9004",
                "quantity": 1
              },
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "12391MGSD30",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3
              },
              {
                "part_code": "91344K64NN2",
                "quantity": 1
              },
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          }
        }
      }
    ]
  },
  {
    "catalog_key": "nc750xdct",
    "primary_modelo_pdf": "NC 750X DCT (2026)",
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "12391MGSD30",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3
              },
              {
                "part_code": "91303KPS730",
                "quantity": 1
              },
              {
                "part_code": "91344PC9004",
                "quantity": 1
              },
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "12391MGSD30",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3
              },
              {
                "part_code": "91344K64NN2",
                "quantity": 1
              },
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          }
        }
      }
    ]
  },
  {
    "catalog_key": "xadv",
    "primary_modelo_pdf": "X-ADV (2022~2025)",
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
            "individual_parts": [
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1
              },
              {
                "part_code": "15412MGSD01",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "90545KF0000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "91303KK3930",
                "quantity": 1
              },
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "91344PC9004",
                "quantity": 1
              },
              {
                "part_code": "12391MGSD30",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1
              },
              {
                "part_code": "15412MGSD01",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              }
            ],
            "kit_parts": []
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "12391MGSD30",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3
              },
              {
                "part_code": "91344K64NN2",
                "quantity": 1
              },
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKTD00",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          }
        }
      }
    ]
  },
  {
    "catalog_key": "crf1100africatwin",
    "primary_modelo_pdf": "CRF 1100A/A4 MT (2021~2024)",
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "12391HL4000",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3
              },
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "91356425005",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 2
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "12229HL4000",
                "quantity": 2
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2
              },
              {
                "part_code": "9410912000",
                "quantity": 2
              }
            ],
            "kit_parts": []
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "12229HL4000",
                "quantity": 2
              },
              {
                "part_code": "12391HL4000",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3
              },
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "91356425005",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 2
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2
              },
              {
                "part_code": "9410912000",
                "quantity": 2
              }
            ],
            "kit_parts": []
          }
        }
      }
    ]
  },
  {
    "catalog_key": "crf1100africatwindct",
    "primary_modelo_pdf": "CRF 1100D/D4 DCT (2021~2024)",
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "91356425005",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3
              },
              {
                "part_code": "12391HL4000",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 2
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "12229HL4000",
                "quantity": 2
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1
              },
              {
                "part_code": "91302PA9003",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2
              },
              {
                "part_code": "9410912000",
                "quantity": 2
              }
            ],
            "kit_parts": []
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 2
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "12229HL4000",
                "quantity": 2
              },
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "91356425005",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 3
              },
              {
                "part_code": "12391HL4000",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 2
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              },
              {
                "part_code": "15412MGSD21",
                "quantity": 1
              },
              {
                "part_code": "91302K0G911",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKSE00",
                "quantity": 2
              },
              {
                "part_code": "9410912000",
                "quantity": 2
              }
            ],
            "kit_parts": []
          }
        }
      }
    ]
  },
  {
    "catalog_key": "cbr1000rrr",
    "primary_modelo_pdf": "CBR 1000 RR-R FIREBLADE SP (2026)",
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKRG20",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "91356425005",
                "quantity": 1
              },
              {
                "part_code": "12391MKRD10",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKRG20",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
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
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "2": {
            "individual_parts": [],
            "kit_parts": []
          },
          "3": {
            "individual_parts": [
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "4": {
            "individual_parts": [
              {
                "part_code": "17210MKRGH0",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "5": {
            "individual_parts": [
              {
                "part_code": "12391MKRD10",
                "quantity": 1
              },
              {
                "part_code": "90543MV9670",
                "quantity": 4
              },
              {
                "part_code": "91356425005",
                "quantity": 1
              },
              {
                "part_code": "91303377000",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              },
              {
                "part_code": "15410MFJD02",
                "quantity": 1
              }
            ],
            "kit_parts": []
          },
          "6": {
            "individual_parts": [],
            "kit_parts": []
          },
          "7": {
            "individual_parts": [
              {
                "part_code": "17210MKRGH0",
                "quantity": 1
              },
              {
                "part_code": "9410912000",
                "quantity": 1
              }
            ],
            "kit_parts": []
          }
        }
      }
    ]
  }
];

const BY_KEY = new Map<string, ClientModelVariantsGroup>(
  CLIENT_MULTI_VARIANT_MODELS.map((g) => [g.catalog_key, g])
);

export function normalizeClientModelCatalogKey(modelName: string): string {
  const clean = String(modelName || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (!clean) return "";
  if (clean.includes("pop 110") || clean.includes("pop110")) return "pop110i";
  if (clean.includes("cg 160") || clean.includes("cg160")) return "cg160";
  if (clean.includes("hornet 500") || clean.includes("cb 500 hornet") || clean.includes("cb 500f") || clean.includes("cb500f")) return "cbhornet500";
  if (clean.includes("cb 650") || clean.includes("cb650")) return clean.includes("cbr") ? "" : "cb650r";
  if (clean.includes("nc 750x dct") || clean.includes("nc750x dct")) return "nc750xdct";
  if (clean.includes("nc 750x") || clean.includes("nc750x")) return "nc750x";
  if (clean.includes("x-adv") || clean.includes("x adv") || clean.includes("xadv")) return "xadv";
  if ((clean.includes("africa twin") || clean.includes("crf 1100") || clean.includes("crf1100")) && clean.includes("dct")) return "crf1100africatwindct";
  if (clean.includes("africa twin") || clean.includes("crf 1100") || clean.includes("crf1100")) return "crf1100africatwin";
  if (clean.includes("cbr 1000") || clean.includes("cbr1000") || clean.includes("fireblade")) return "cbr1000rrr";
  return "";
}

export function getClientVariantsForModel(modelName: string): ClientModelVariantsGroup | null {
  const key = normalizeClientModelCatalogKey(modelName);
  return key ? BY_KEY.get(key) ?? null : null;
}

/**
 * Computes summary for a specific model variant (when a model card has e.g. 2022~2025 vs 2026)
 * preserving engine oil & optional workshop items from the live model revision parts and using live partsMap prices.
 */
export function computeSummaryForModelVariant(
  model: MotoModel,
  revisionNumber: number,
  variant: ClientModelVariant,
  allRevisionParts: RevisionPart[],
  partsMap: Record<string, Part>,
  tmoMapValue?: number | null
): ComputedRevisionSummary {
  const variantRev = variant.revisions[revisionNumber];
  const variantTmo = variant.tmo_by_revision[revisionNumber - 1] ?? tmoMapValue ?? null;

  if (!variantRev) {
    return computeModelRevision(model.id, revisionNumber, allRevisionParts, partsMap, model.labor_price, {
      oilLiters: model.oil_liters,
      oilSaleMode: model.oil_sale_mode,
      tmoHours: variantTmo,
      publicDisplay: true, modelName: model.name,
      freeFirstTwoLabor: model.free_first_two_labor,
    });
  }

  // Keep engine oil & optional workshop items from the base model revision
  const existingModelRevRows = allRevisionParts.filter(
    (rp) => rp.model_id === model.id && rp.revision_number === revisionNumber
  );

  const syntheticRevParts: RevisionPart[] = [];
  const seenCanon = new Set<string>();
  let nextId = -1;

  for (const item of [...variantRev.individual_parts, ...variantRev.kit_parts]) {
    const canon = normalizeRevisionPartCodeKey(item.part_code);
    const liveKey = Object.keys(partsMap).find((k) => normalizeRevisionPartCodeKey(k) === canon) || item.part_code;
    if (seenCanon.has(canon) || !partsMap[liveKey]) continue;
    seenCanon.add(canon);
    syntheticRevParts.push({
      id: nextId--,
      model_id: model.id,
      revision_number: revisionNumber,
      part_code: liveKey,
      quantity: item.quantity,
    });
  }

  let keptBaseOil = false;
  for (const rp of existingModelRevRows) {
    const p = partsMap[rp.part_code];
    if (!p) continue;
    const isRealOil = !p.is_optional && isEngineOilPart(p);
    const isWorkshopOpt =
      Boolean(p.is_optional) ||
      normalizeRevisionPartCodeKey(p.code) === "1000000";
    if (!isRealOil && !isWorkshopOpt) continue;
    if (isKitPart(p)) continue;
    if (isRealOil) {
      if (keptBaseOil) continue;
      keptBaseOil = true;
    }
    const canon = normalizeRevisionPartCodeKey(rp.part_code);
    if (!seenCanon.has(canon)) {
      seenCanon.add(canon);
      syntheticRevParts.push(rp);
    }
  }

  return computeModelRevision(
    model.id,
    revisionNumber,
    syntheticRevParts,
    partsMap,
    model.labor_price,
    {
      oilLiters: model.oil_liters,
      oilSaleMode: model.oil_sale_mode,
      tmoHours: variantTmo,
      publicDisplay: true, modelName: model.name,
      freeFirstTwoLabor: model.free_first_two_labor,
    }
  );
}
