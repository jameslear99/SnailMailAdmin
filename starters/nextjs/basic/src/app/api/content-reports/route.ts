import { NextResponse } from "next/server";

import { getAdminDb } from "@/lib/firebase-admin";
import { requireAdminApi } from "@/lib/require-admin-api";

function timestampIso(value: unknown): string | null {
  if (value && typeof value === "object" && "toDate" in value) {
    const date = (value as { toDate?: () => Date }).toDate?.();
    if (date instanceof Date && !Number.isNaN(date.getTime())) return date.toISOString();
  }
  if (typeof value === "string" && value.trim()) return value;
  return null;
}

/** List app-filed content reports, newest first. */
export async function GET(req: Request) {
  const auth = await requireAdminApi(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const snap = await getAdminDb()
      .collection("contentReports")
      .orderBy("createdAt", "desc")
      .limit(500)
      .get();

    const reports = snap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        reporterUid: String(data.reporterUid ?? ""),
        reportedUid: String(data.reportedUid ?? ""),
        reportedUsername: String(data.reportedUsername ?? ""),
        reason: String(data.reason ?? ""),
        status: String(data.status ?? "pending"),
        createdAt: timestampIso(data.createdAt),
        reviewedAt: timestampIso(data.reviewedAt),
        reviewedBy: typeof data.reviewedBy === "string" ? data.reviewedBy : null,
      };
    });

    return NextResponse.json({ reports });
  } catch (err) {
    console.error("content reports list failed", err);
    return NextResponse.json({ error: "Could not load reports." }, { status: 500 });
  }
}

/** Mark a report reviewed or return it to pending. */
export async function PATCH(req: Request) {
  const auth = await requireAdminApi(req);
  if (auth instanceof NextResponse) return auth;

  let body: { id?: unknown; status?: unknown };
  try {
    body = (await req.json()) as { id?: unknown; status?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const status = typeof body.status === "string" ? body.status.trim() : "";
  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }
  if (status !== "reviewed" && status !== "pending") {
    return NextResponse.json({ error: "status must be reviewed or pending" }, { status: 400 });
  }

  try {
    const ref = getAdminDb().collection("contentReports").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    if (status === "reviewed") {
      await ref.update({
        status: "reviewed",
        reviewedAt: new Date(),
        reviewedBy: auth.uid,
      });
    } else {
      await ref.update({
        status: "pending",
        reviewedAt: null,
        reviewedBy: null,
      });
    }

    return NextResponse.json({ id, status });
  } catch (err) {
    console.error("content reports update failed", err);
    return NextResponse.json({ error: "Could not update report." }, { status: 500 });
  }
}
