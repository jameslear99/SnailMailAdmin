import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { completeSnailLook } from "../src/lib/complete-snail-look";
import { dartStringHashCode } from "../src/lib/dart-vm-hash";
import { DartVmRandom } from "../src/lib/dart-vm-random";
import { userDocToLobAddress } from "../src/lib/lob-address";
import { parseSnailLookFromProfile } from "../src/lib/parse-snail-look";
import {
  deliveryAllowsRetroactivePrint,
  resolveReceivesPhysicalMail,
} from "../src/lib/physical-mail-entitlement";
import {
  isInPrintQueue,
  isWaitingOnAddressDelivery,
} from "../src/lib/print-fulfillment";

describe("resolveReceivesPhysicalMail", () => {
  it("revoke override wins over an active subscription", () => {
    assert.equal(
      resolveReceivesPhysicalMail(
        {
          physicalMailEntitlementOverride: { active: false, source: "admin" },
          snailmailSubscription: { active: true },
        },
        { receivesPhysicalMail: true },
      ),
      false,
    );
  });

  it("follows subscription after the override is cleared", () => {
    assert.equal(
      resolveReceivesPhysicalMail(
        { snailmailSubscription: { active: true } },
        { receivesPhysicalMail: false },
      ),
      true,
    );
  });
});

describe("deliveryAllowsRetroactivePrint", () => {
  it("skips ordinary posts and excluded recipients", () => {
    assert.equal(deliveryAllowsRetroactivePrint({ includeInMonthlyMail: false }), false);
    assert.equal(
      deliveryAllowsRetroactivePrint({
        includeInMonthlyMail: true,
        physicalMailRequested: false,
      }),
      false,
    );
  });

  it("allows monthly cards the sender requested", () => {
    assert.equal(
      deliveryAllowsRetroactivePrint({
        includeInMonthlyMail: true,
        physicalMailRequested: true,
      }),
      true,
    );
  });
});

describe("print queue vs waiting on address", () => {
  it("queues only unprinted awaiting_print rows", () => {
    assert.equal(isInPrintQueue({ deliveryStatus: "awaiting_print" }), true);
    assert.equal(isInPrintQueue({ deliveryStatus: "digital_only" }), false);
    assert.equal(isInPrintQueue({ deliveryStatus: "missing_address" }), false);
    assert.equal(isInPrintQueue({ deliveryStatus: "pending_fulfillment" }), false);
    assert.equal(
      isInPrintQueue({ deliveryStatus: "awaiting_print", isPhysicallyPrinted: true }),
      false,
    );
  });

  it("treats monthly digital_only as waiting on address", () => {
    assert.equal(
      isWaitingOnAddressDelivery({
        deliveryStatus: "digital_only",
        includeInMonthlyMail: true,
        physicalMailRequested: true,
      }),
      true,
    );
    assert.equal(
      isWaitingOnAddressDelivery({
        deliveryStatus: "digital_only",
        includeInMonthlyMail: false,
      }),
      false,
    );
    assert.equal(isWaitingOnAddressDelivery({ deliveryStatus: "missing_address" }), true);
  });

  it("rejects an incomplete mailing address", () => {
    assert.equal(
      userDocToLobAddress({
        address: { name: "Fern", line1: "12 Garden Ln", city: "Boulder" },
      }).ok,
      false,
    );
    assert.equal(
      userDocToLobAddress({
        address: {
          name: "Fern",
          line1: "12 Garden Ln",
          city: "Boulder",
          state: "CO",
          zip: "80302",
          country: "US",
        },
      }).ok,
      true,
    );
  });
});

describe("incomplete snail looks", () => {
  it("parses a partial look instead of dropping it", () => {
    const look = parseSnailLookFromProfile({
      snail: {
        look: {
          antennaAssetId: "ant-keep",
          bodyColor: 0xff6e8b5e,
          shellColor: 0xff8b9e7a,
        },
      },
    });
    assert.equal(look?.antennaAssetId, "ant-keep");
    assert.equal(look?.bodyAssetId, "");
  });

  it("matches Dart VM hash and Random picks used by the app", () => {
    const fixtures: Array<[string, number, number[]]> = [
      ["snail-1", 362315783, [4, 0, 2, 3, 0, 1, 4, 0]],
      ["abc", 756227931, [0, 0, 1, 3, 3, 1, 2, 2]],
      ["550e8400-e29b-41d4-a716-446655440000", 378055722, [3, 2, 3, 1, 3, 2, 3, 3]],
      ["", 1, [4, 2, 0, 4, 0, 2, 3, 4]],
      ["Fernwick", 543873542, [1, 3, 1, 4, 3, 2, 0, 3]],
    ];
    for (const [seed, hash, picks] of fixtures) {
      assert.equal(dartStringHashCode(seed), hash);
      const rng = new DartVmRandom(hash);
      assert.deepEqual(
        Array.from({ length: 8 }, () => rng.nextInt(5)),
        picks,
      );
    }
  });

  it("fills missing slots in Flutter category order from one seeded Random", () => {
    const catalog = new Map([
      [
        "antenna",
        [
          { id: "ant-a", category: "antenna" as const, stackOrder: 10 },
          { id: "ant-b", category: "antenna" as const, stackOrder: 11 },
          { id: "ant-c", category: "antenna" as const, stackOrder: 12 },
          { id: "ant-d", category: "antenna" as const, stackOrder: 13 },
          { id: "ant-e", category: "antenna" as const, stackOrder: 14 },
        ],
      ],
      [
        "body",
        [
          { id: "body-a", category: "body" as const, stackOrder: 20 },
          { id: "body-b", category: "body" as const, stackOrder: 21 },
          { id: "body-c", category: "body" as const, stackOrder: 22 },
          { id: "body-d", category: "body" as const, stackOrder: 23 },
          { id: "body-e", category: "body" as const, stackOrder: 24 },
        ],
      ],
      [
        "shell",
        [
          { id: "shell-a", category: "shell" as const, stackOrder: 30 },
          { id: "shell-b", category: "shell" as const, stackOrder: 31 },
          { id: "shell-c", category: "shell" as const, stackOrder: 32 },
          { id: "shell-d", category: "shell" as const, stackOrder: 33 },
          { id: "shell-e", category: "shell" as const, stackOrder: 34 },
        ],
      ],
      [
        "face",
        [
          { id: "face-a", category: "face" as const, stackOrder: 40 },
          { id: "face-b", category: "face" as const, stackOrder: 41 },
          { id: "face-c", category: "face" as const, stackOrder: 42 },
          { id: "face-d", category: "face" as const, stackOrder: 43 },
          { id: "face-e", category: "face" as const, stackOrder: 44 },
        ],
      ],
    ]);

    // snail-1 nextInt(5) = [4,0,2,3, ...]
    const filled = completeSnailLook(
      {
        antennaAssetId: "",
        bodyAssetId: "",
        shellAssetId: "",
        faceAssetId: "",
        antennaColor: "#6e8b5e",
        bodyColor: "#6e8b5e",
        shellColor: "#8b9e7a",
      },
      catalog,
      "snail-1",
    );
    assert.equal(filled?.antennaAssetId, "ant-e");
    assert.equal(filled?.bodyAssetId, "body-a");
    assert.equal(filled?.shellAssetId, "shell-c");
    assert.equal(filled?.faceAssetId, "face-d");

    const kept = completeSnailLook(
      {
        antennaAssetId: "ant-keep",
        bodyAssetId: "",
        shellAssetId: "",
        faceAssetId: "",
        antennaColor: "#6e8b5e",
        bodyColor: "#6e8b5e",
        shellColor: "#8b9e7a",
      },
      catalog,
      "snail-1",
    );
    // antenna already set, so first nextInt applies to body
    assert.equal(kept?.antennaAssetId, "ant-keep");
    assert.equal(kept?.bodyAssetId, "body-e");
    assert.equal(kept?.shellAssetId, "shell-a");
    assert.equal(kept?.faceAssetId, "face-c");
  });
});
