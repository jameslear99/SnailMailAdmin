/**
 * Fill missing catalog IDs the same way Flutter `SnailArtCatalog.resolveLook`
 * does: one Dart VM Random seeded with `seed.hashCode`, walking antenna, body,
 * shell, then face. Accessory is never auto-filled.
 */

import { dartStringHashCode } from "@/lib/dart-vm-hash";
import { DartVmRandom } from "@/lib/dart-vm-random";
import type { ParsedSnailLook } from "@/lib/parse-snail-look";
import {
  DEFAULT_STACK_ORDER,
  type SnailArtCategory,
} from "@/lib/snail-art-types";

export type CatalogPickAsset = {
  id: string;
  category: SnailArtCategory;
  stackOrder: number;
};

const REQUIRED_SLOTS: SnailArtCategory[] = ["antenna", "body", "shell", "face"];

export function compareCatalogPickOrder(a: CatalogPickAsset, b: CatalogPickAsset): number {
  const baseA = DEFAULT_STACK_ORDER[a.category];
  const baseB = DEFAULT_STACK_ORDER[b.category];
  if (baseA !== baseB) return baseA - baseB;
  return a.stackOrder - b.stackOrder;
}

function slotId(look: ParsedSnailLook | null, cat: SnailArtCategory): string {
  if (!look) return "";
  if (cat === "antenna") return look.antennaAssetId;
  if (cat === "body") return look.bodyAssetId;
  if (cat === "shell") return look.shellAssetId;
  if (cat === "face") return look.faceAssetId;
  return look.accessoryAssetId ?? "";
}

export function completeSnailLook(
  look: ParsedSnailLook | null,
  assetsByCategory: Map<SnailArtCategory, CatalogPickAsset[]>,
  seed: string,
): ParsedSnailLook | null {
  const rng = new DartVmRandom(dartStringHashCode(seed));
  const picked: Partial<Record<SnailArtCategory, string>> = {};

  for (const cat of REQUIRED_SLOTS) {
    const current = slotId(look, cat).trim();
    if (current) {
      picked[cat] = current;
      continue;
    }
    const list = [...(assetsByCategory.get(cat) ?? [])].sort(compareCatalogPickOrder);
    if (list.length === 0) continue;
    picked[cat] = list[rng.nextInt(list.length)]!.id;
  }

  const antennaAssetId = picked.antenna ?? "";
  const bodyAssetId = picked.body ?? "";
  const shellAssetId = picked.shell ?? "";
  const faceAssetId = picked.face ?? "";
  if (!antennaAssetId || !bodyAssetId || !shellAssetId || !faceAssetId) {
    return look;
  }

  return {
    antennaAssetId,
    bodyAssetId,
    shellAssetId,
    faceAssetId,
    accessoryAssetId: look?.accessoryAssetId,
    antennaColor: look?.antennaColor ?? "#6e8b5e",
    bodyColor: look?.bodyColor ?? "#6e8b5e",
    shellColor: look?.shellColor ?? "#8b9e7a",
  };
}
