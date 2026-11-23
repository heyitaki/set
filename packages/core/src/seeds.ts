/** Mode ids (req 6). */
export const MODES = ["full", "trial60", "trial180", "findall", "isset", "third", "daily"] as const;
export type Mode = (typeof MODES)[number];

/** Modes with a `targetMask` practice variant (req 13). */
export const MASKABLE_MODES: readonly Mode[] = ["findall", "third"];

/** Room-code alphabet (req 17), also used for seed randomness (req 6). No 0/O/1/I/L. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const SEED_RANDOM_LENGTH = 12;

// Web Crypto (Node, Workers; the app polyfills getRandomValues on Hermes). ES2022 lib has no type
// for it. Read at call time so a polyfill installed after this module loads still applies.
const webCrypto = () =>
  (globalThis as unknown as { crypto: { getRandomValues(a: Uint8Array): Uint8Array } }).crypto;

/** `length` characters from `CODE_ALPHABET`, unbiased via byte rejection. */
export function randomCode(length: number): string {
  const limit = 256 - (256 % CODE_ALPHABET.length);
  let out = "";
  while (out.length < length) {
    for (const b of webCrypto().getRandomValues(new Uint8Array(length * 2))) {
      if (b < limit && out.length < length) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
    }
  }
  return out;
}

/** `<mode>:<random>` plus `:m<mask>` for a practice variant (req 6). */
export function newSeed(mode: Exclude<Mode, "daily">, targetMask?: number): string {
  const seed = `${mode}:${randomCode(SEED_RANDOM_LENGTH)}`;
  return targetMask === undefined ? seed : `${seed}:m${targetMask}`;
}

/** `daily:<UTC yyyy-mm-dd>` for the UTC date of `at` (req 14). */
export function dailySeed(at: Date): string {
  return `daily:${at.toISOString().slice(0, 10)}`;
}

export interface ParsedSeed {
  /** UTC `yyyy-mm-dd`, daily seeds only. */
  date?: string;
  mode: Mode;
  targetMask?: number;
}

const RANDOM_RE = new RegExp(`^[${CODE_ALPHABET}]{${SEED_RANDOM_LENGTH}}$`);

/** Parses a seed of req 6's form, or returns null if it is malformed. */
export function parseSeed(seed: string): ParsedSeed | null {
  const parts = seed.split(":");
  const mode = parts[0] as Mode;
  if (!MODES.includes(mode)) return null;
  if (mode === "daily") {
    const date = parts[1];
    if (parts.length !== 2 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    // Rejects impossible dates such as 2026-02-30.
    const d = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) return null;
    return { date, mode };
  }
  if (parts.length < 2 || parts.length > 3 || !RANDOM_RE.test(parts[1])) return null;
  if (parts.length === 2) return { mode };
  const m = /^m([1-9]|1[0-5])$/.exec(parts[2]);
  if (!m || !MASKABLE_MODES.includes(mode)) return null;
  return { mode, targetMask: Number(m[1]) };
}
