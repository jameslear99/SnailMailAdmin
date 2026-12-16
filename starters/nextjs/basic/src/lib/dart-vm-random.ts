/**
 * Dart VM `Random(seed)` — MWC with the 64-bit seed mix and four cranks
 * used by Flutter `SnailArtCatalog.resolveLook`.
 */

function asI64(n: bigint): bigint {
  return BigInt.asIntN(64, n);
}

function asU64(n: bigint): bigint {
  return BigInt.asUintN(64, n);
}

function setupSeed(seed: number): bigint {
  let n = asI64(BigInt(seed));
  n = asI64(~n + (n << BigInt(21)));
  n = asI64(n ^ (asU64(n) >> BigInt(24)));
  n = asI64(n * BigInt(265));
  n = asI64(n ^ (asU64(n) >> BigInt(14)));
  n = asI64(n * BigInt(21));
  n = asI64(n ^ (asU64(n) >> BigInt(28)));
  n = asI64(n + (n << BigInt(31)));
  if (n === BigInt(0)) n = BigInt(0x5a17);
  return n;
}

const A = BigInt(0xffffda61);
const MASK32 = BigInt(0xffffffff);
const POW2_32 = BigInt(1) << BigInt(32);

export class DartVmRandom {
  private state: bigint;

  constructor(seed: number) {
    this.state = setupSeed(seed);
    this.nextState();
    this.nextState();
    this.nextState();
    this.nextState();
  }

  private nextState(): void {
    const stateLo = this.state & MASK32;
    const stateHi = asU64(this.state) >> BigInt(32);
    this.state = asI64(A * stateLo + stateHi);
  }

  nextInt(max: number): number {
    if (max <= 0) {
      throw new RangeError("max must be positive");
    }
    if ((max & -max) === max) {
      this.nextState();
      return Number((this.state & MASK32) & BigInt(max - 1));
    }

    let rnd32: bigint;
    let result: bigint;
    do {
      this.nextState();
      rnd32 = this.state & MASK32;
      result = rnd32 % BigInt(max);
    } while (rnd32 - result + BigInt(max) > POW2_32);
    return Number(result);
  }
}
