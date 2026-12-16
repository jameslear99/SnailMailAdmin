/**
 * Dart VM `String.hashCode` (Jenkins combine + 30-bit finalize).
 * Used so incomplete snail looks pick the same default layers as the iOS app.
 */

function combineHashes(hash: number, other: number): number {
  hash = (hash + other) >>> 0;
  hash = (hash + ((hash << 10) >>> 0)) >>> 0;
  hash = (hash ^ (hash >>> 6)) >>> 0;
  return hash;
}

function finalizeHash(hash: number, hashbits = 30): number {
  hash = (hash + ((hash << 3) >>> 0)) >>> 0;
  hash = (hash ^ (hash >>> 11)) >>> 0;
  hash = (hash + ((hash << 15) >>> 0)) >>> 0;
  if (hashbits < 32) hash &= (1 << hashbits) - 1;
  return hash === 0 ? 1 : hash;
}

/** Same value Flutter sees for `seed.hashCode` on the Dart VM. */
export function dartStringHashCode(value: string): number {
  let hash = 0;
  for (const ch of value) {
    hash = combineHashes(hash, ch.codePointAt(0) ?? 0);
  }
  return finalizeHash(hash, 30);
}
