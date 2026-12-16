import { FieldValue, type Firestore, Timestamp } from "firebase-admin/firestore";

import { userDocToLobAddress } from "@/lib/lob-address";

export type PhysicalMailEntitlementOverride = {
  active: boolean;
  reason?: string;
  grantedBy?: string;
  grantedAt?: Timestamp;
  source?: "admin";
};

export type SnailmailSubscription = {
  active: boolean;
  expiresAt?: Timestamp;
  platform?: string;
  updatedAt?: Timestamp;
  source?: "revenuecat_webhook" | "stripe_webhook" | "admin";
};

/** Effective physical-mail entitlement for a recipient. */
export function resolveReceivesPhysicalMail(
  userData: Record<string, unknown> | undefined,
  publicProfileData: Record<string, unknown> | undefined,
): boolean {
  const override = userData?.physicalMailEntitlementOverride as
    | PhysicalMailEntitlementOverride
    | undefined;
  if (override != null && typeof override.active === "boolean") {
    return override.active;
  }

  const subscription = userData?.snailmailSubscription as
    | SnailmailSubscription
    | undefined;
  if (subscription != null && typeof subscription.active === "boolean") {
    return subscription.active;
  }

  return publicProfileData?.receivesPhysicalMail === true;
}

export async function loadReceivesPhysicalMail(
  db: Firestore,
  uid: string,
): Promise<boolean> {
  const [userSnap, publicSnap] = await Promise.all([
    db.collection("users").doc(uid).get(),
    db.collection("publicProfiles").doc(uid).get(),
  ]);
  return resolveReceivesPhysicalMail(
    userSnap.data(),
    publicSnap.data(),
  );
}

async function writePublicReceivesPhysicalMail(
  db: Firestore,
  uid: string,
  receivesPhysicalMail: boolean,
): Promise<void> {
  await db.collection("publicProfiles").doc(uid).set(
    {
      receivesPhysicalMail,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
}

const RETROACTIVE_FLIP_DAYS = 7;
const DELIVERY_BATCH_LIMIT = 200;

/**
 * Monthly-mail deliveries that can enter the print queue after a grant.
 * Ordinary posts, excluded recipients, and unmarked monthly posts stay digital.
 */
export function deliveryAllowsRetroactivePrint(
  data:
    | {
        physicalMailRequested?: unknown;
        includeInMonthlyMail?: unknown;
      }
    | undefined,
): boolean {
  if (data == null) return false;
  if (data.physicalMailRequested === false) return false;
  if (data.includeInMonthlyMail === false) return false;
  if (data.includeInMonthlyMail === true) return true;
  return data.physicalMailRequested !== false;
}

function deliveryAlreadyPrinted(data: Record<string, unknown> | undefined): boolean {
  if (data == null) return false;
  if (data.isPhysicallyPrinted === true) return true;
  return data.physicalPrintedAt != null && data.physicalPrintedAt !== "";
}

/**
 * When granting physical mail, flip recent eligible `digital_only` deliveries
 * to `awaiting_print` so they enter the print queue.
 */
export async function retroactiveFlipDigitalOnlyDeliveries(
  db: Firestore,
  recipientUid: string,
): Promise<number> {
  const userSnap = await db.collection("users").doc(recipientUid).get();
  if (!userDocToLobAddress(userSnap.data() ?? {}).ok) {
    return 0;
  }

  const cutoff = Timestamp.fromMillis(
    Date.now() - RETROACTIVE_FLIP_DAYS * 24 * 60 * 60 * 1000,
  );

  const snap = await db
    .collectionGroup("deliveries")
    .where("recipientUserId", "==", recipientUid)
    .where("deliveryStatus", "==", "digital_only")
    .where("createdAt", ">=", cutoff)
    .limit(DELIVERY_BATCH_LIMIT)
    .get();

  if (snap.empty) return 0;

  const batch = db.batch();
  let flipped = 0;
  for (const doc of snap.docs) {
    if (!deliveryAllowsRetroactivePrint(doc.data())) continue;
    batch.update(doc.ref, { deliveryStatus: "awaiting_print" });
    flipped += 1;
  }
  if (flipped === 0) return 0;
  await batch.commit();
  return flipped;
}

/** Pull unprinted queued cards out of the print path after a revoke. */
export async function unqueueAwaitingPrintDeliveries(
  db: Firestore,
  recipientUid: string,
): Promise<number> {
  let total = 0;
  for (;;) {
    const snap = await db
      .collectionGroup("deliveries")
      .where("recipientUserId", "==", recipientUid)
      .where("deliveryStatus", "==", "awaiting_print")
      .limit(DELIVERY_BATCH_LIMIT)
      .get();
    if (snap.empty) break;

    const batch = db.batch();
    let unqueued = 0;
    for (const doc of snap.docs) {
      if (deliveryAlreadyPrinted(doc.data())) continue;
      batch.update(doc.ref, { deliveryStatus: "digital_only" });
      unqueued += 1;
    }
    if (unqueued === 0) break;
    await batch.commit();
    total += unqueued;
    if (snap.size < DELIVERY_BATCH_LIMIT) break;
  }
  return total;
}

export async function setPhysicalMailEntitlement(
  db: Firestore,
  params: {
    uid: string;
    receivesPhysicalMail: boolean;
    grantedBy: string;
    reason?: string;
  },
): Promise<{ flippedDeliveries: number; unqueuedDeliveries: number }> {
  const { uid, receivesPhysicalMail, grantedBy, reason } = params;
  const override: PhysicalMailEntitlementOverride = {
    active: receivesPhysicalMail,
    grantedBy,
    grantedAt: Timestamp.now(),
    source: "admin",
    ...(reason?.trim() ? { reason: reason.trim() } : {}),
  };

  const batch = db.batch();
  batch.set(
    db.collection("users").doc(uid),
    { physicalMailEntitlementOverride: override },
    { merge: true },
  );
  batch.set(
    db.collection("publicProfiles").doc(uid),
    {
      receivesPhysicalMail,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  await batch.commit();

  let flippedDeliveries = 0;
  let unqueuedDeliveries = 0;
  if (receivesPhysicalMail) {
    flippedDeliveries = await retroactiveFlipDigitalOnlyDeliveries(db, uid);
  } else {
    unqueuedDeliveries = await unqueueAwaitingPrintDeliveries(db, uid);
  }

  return { flippedDeliveries, unqueuedDeliveries };
}

/**
 * Remove admin override, restore the public flag from subscription/legacy
 * resolve order, and sync the print queue to the resulting entitlement.
 */
export async function clearPhysicalMailEntitlementOverride(
  db: Firestore,
  uid: string,
): Promise<{ receivesPhysicalMail: boolean; flippedDeliveries: number; unqueuedDeliveries: number }> {
  await db.collection("users").doc(uid).update({
    physicalMailEntitlementOverride: FieldValue.delete(),
  });

  const [userSnap, publicSnap] = await Promise.all([
    db.collection("users").doc(uid).get(),
    db.collection("publicProfiles").doc(uid).get(),
  ]);
  const receivesPhysicalMail = resolveReceivesPhysicalMail(
    userSnap.data(),
    publicSnap.data(),
  );
  await writePublicReceivesPhysicalMail(db, uid, receivesPhysicalMail);

  let flippedDeliveries = 0;
  let unqueuedDeliveries = 0;
  if (receivesPhysicalMail) {
    flippedDeliveries = await retroactiveFlipDigitalOnlyDeliveries(db, uid);
  } else {
    unqueuedDeliveries = await unqueueAwaitingPrintDeliveries(db, uid);
  }

  return { receivesPhysicalMail, flippedDeliveries, unqueuedDeliveries };
}
