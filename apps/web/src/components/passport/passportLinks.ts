export const PASSPORT_IDS = ["g2-0712", "g1-0712", "blocked-0712"] as const;

export type PassportId = (typeof PASSPORT_IDS)[number];

export const PASSPORT_CASE_LABELS: Record<PassportId, string> = {
  "g2-0712": "G2 · Liquidação",
  "g1-0712": "G1 · Transferência",
  "blocked-0712": "Bloqueio simulado",
};

export const G1_PASSPORT_HASH = "0xae36dd0c56fa02af17ae2c0c2ea435b6e334bf2679fed52a7e3b323b56ba0c0d";
export const G2_PASSPORT_HASH = "0x63a04c30e41adee92a1eecb6e9efdefde5eff4c768982fdc23e6c803d6cabfdd";

export function parsePassportId(value: string | string[] | undefined) {
  return PASSPORT_IDS.find((id) => id === value);
}

export function passportHref(id: PassportId = "g2-0712") {
  return "/?view=passport&operation=" + id;
}
