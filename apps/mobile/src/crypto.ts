import { uuid } from "expo-modules-core";

/**
 * Hermes has no Web Crypto, and `@trios/core` draws seeds from
 * `crypto.getRandomValues` (req 6). expo-modules-core's native UUID v4 is
 * backed by the OS CSPRNG, so its bytes serve without another native module.
 * Bytes 6 and 8 carry the version and variant bits; the other 14 are random.
 */
if (typeof globalThis.crypto?.getRandomValues !== "function") {
  const getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
    if (!array) return array;
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    let filled = 0;
    while (filled < bytes.length) {
      const hex = uuid.v4().replace(/-/g, "");
      for (let i = 0; i < 16 && filled < bytes.length; i++)
        if (i !== 6 && i !== 8) bytes[filled++] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
    }
    return array;
  };
  (globalThis as { crypto?: Partial<Crypto> }).crypto = { getRandomValues } as Partial<Crypto>;
}
