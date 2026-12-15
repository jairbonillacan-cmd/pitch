export const RECORD_PRIVACY_BLOCKS = {
  record: {
    label: "Récord",
    hint: "Ganados, perdidos y en qué aciertas.",
    fields: {
      wonLost: "Ganados y perdidos",
      hitRate: "Porcentaje de acierto",
      byLeague: "Acierto por liga",
      byMarket: "Acierto por mercado",
      streaks: "Rachas",
    },
  },
  performance: {
    label: "Rendimiento",
    hint: "Qué tan bien rinden tus unidades.",
    fields: {
      yield: "Rendimiento sobre unidades jugadas",
      roi: "Retorno sobre tu banca",
      clv: "Ventaja promedio contra el momio justo",
      avgOdds: "Momio promedio",
      months: "Mejor y peor mes",
    },
  },
  bank: {
    label: "Saldo y curva",
    hint: "Tu saldo en unidades. Los montos en pesos nunca son públicos.",
    fields: {
      netUnits: "Saldo en unidades",
      curve: "Curva de saldo",
    },
  },
  history: {
    label: "Historial de picks",
    hint: "Tus picks ya cerrados. Los abiertos nunca se muestran.",
    fields: {
      settledPicks: "Picks cerrados",
    },
  },
} as const;

export type RecordPrivacyBlock = keyof typeof RECORD_PRIVACY_BLOCKS;
export type RecordPrivacy = {
  [B in RecordPrivacyBlock]: {
    enabled: boolean;
    fields: { [F in keyof (typeof RECORD_PRIVACY_BLOCKS)[B]["fields"]]: boolean };
  };
};

export const DEFAULT_RECORD_PRIVACY: RecordPrivacy = {
  record: {
    enabled: true,
    fields: { wonLost: true, hitRate: true, byLeague: true, byMarket: true, streaks: true },
  },
  performance: {
    enabled: true,
    fields: { yield: true, roi: false, clv: true, avgOdds: true, months: true },
  },
  bank: { enabled: false, fields: { netUnits: true, curve: true } },
  history: { enabled: true, fields: { settledPicks: true } },
};

export function normalizeRecordPrivacy(raw: unknown): RecordPrivacy {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    { enabled?: unknown; fields?: Record<string, unknown> }
  >;
  const out = structuredClone(DEFAULT_RECORD_PRIVACY) as RecordPrivacy;
  for (const block of Object.keys(RECORD_PRIVACY_BLOCKS) as RecordPrivacyBlock[]) {
    const b = src[block];
    if (!b) continue;
    if (typeof b.enabled === "boolean") out[block].enabled = b.enabled;
    const fields = out[block].fields as Record<string, boolean>;
    for (const f of Object.keys(fields)) {
      const v = b.fields?.[f];
      if (typeof v === "boolean") fields[f] = v;
    }
  }
  return out;
}
