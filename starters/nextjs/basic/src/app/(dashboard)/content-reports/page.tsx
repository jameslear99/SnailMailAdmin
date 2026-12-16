"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { apiFetch, apiJson } from "@/lib/api-fetch";

type ContentReport = {
  id: string;
  reporterUid: string;
  reportedUid: string;
  reportedUsername: string;
  reason: string;
  status: string;
  createdAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
};

function formatWhen(iso: string | null): string {
  if (!iso) return "Unknown";
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function ContentReportsPage() {
  const [reports, setReports] = useState<ContentReport[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"pending" | "all">("pending");

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await apiJson<{ reports: ContentReport[] }>("/api/content-reports");
      setReports(data.reports);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load reports");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const visible = useMemo(
    () => (filter === "pending" ? reports.filter((r) => r.status === "pending") : reports),
    [filter, reports],
  );

  async function setStatus(id: string, status: "reviewed" | "pending") {
    setUpdatingId(id);
    setError(null);
    try {
      const res = await apiFetch("/api/content-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || "Update failed");
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update report");
    } finally {
      setUpdatingId(null);
    }
  }

  const pendingCount = reports.filter((r) => r.status === "pending").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#2E2A24]">Content reports</h1>
          <p className="mt-1 text-[#5C564D]">
            Reports filed in the app (
            <code className="text-xs">contentReports</code> in Firestore).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={busy}
          className="rounded-lg border border-[#C8D5B9] bg-white px-4 py-2 text-sm text-[#2E2A24] hover:bg-[#F0F5EA] disabled:opacity-60"
        >
          Refresh
        </button>
      </div>

      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p className="text-[#5C564D]">
          {busy ? "Loading…" : `${pendingCount} pending · ${reports.length} total`}
        </p>
        <button
          type="button"
          onClick={() => setFilter("pending")}
          className={`rounded-md px-2 py-1 ${filter === "pending" ? "bg-[#E4ECD9] font-medium" : "text-[#5C564D]"}`}
        >
          Pending
        </button>
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={`rounded-md px-2 py-1 ${filter === "all" ? "bg-[#E4ECD9] font-medium" : "text-[#5C564D]"}`}
        >
          All
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#C8D5B9]/60 bg-[#FDFBF7]">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[#C8D5B9]/60 text-xs uppercase tracking-wide text-[#5C564D]">
            <tr>
              <th className="px-4 py-3 font-medium">When</th>
              <th className="px-4 py-3 font-medium">Reported</th>
              <th className="px-4 py-3 font-medium">Reason</th>
              <th className="px-4 py-3 font-medium">Reporter</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C8D5B9]/40">
            {visible.length === 0 && !busy ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#5C564D]">
                  {filter === "pending" ? "No pending reports." : "No reports yet."}
                </td>
              </tr>
            ) : null}
            {visible.map((report) => (
              <tr key={report.id} className="align-top">
                <td className="whitespace-nowrap px-4 py-3 text-[#5C564D]">{formatWhen(report.createdAt)}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-[#2E2A24]">{report.reportedUsername || "—"}</div>
                  <Link
                    href={`/users/${encodeURIComponent(report.reportedUid)}`}
                    className="font-mono text-xs text-[#4F6E43] hover:underline"
                  >
                    {report.reportedUid}
                  </Link>
                </td>
                <td className="max-w-sm px-4 py-3 text-[#2E2A24]">{report.reason || "—"}</td>
                <td className="px-4 py-3">
                  <Link
                    href={`/users/${encodeURIComponent(report.reporterUid)}`}
                    className="font-mono text-xs text-[#4F6E43] hover:underline"
                  >
                    {report.reporterUid || "—"}
                  </Link>
                </td>
                <td className="px-4 py-3 capitalize text-[#5C564D]">{report.status}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  {report.status === "pending" ? (
                    <button
                      type="button"
                      disabled={updatingId === report.id}
                      onClick={() => void setStatus(report.id, "reviewed")}
                      className="text-sm font-medium text-[#4F6E43] hover:underline disabled:opacity-50"
                    >
                      {updatingId === report.id ? "Saving…" : "Mark reviewed"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={updatingId === report.id}
                      onClick={() => void setStatus(report.id, "pending")}
                      className="text-sm text-[#5C564D] hover:underline disabled:opacity-50"
                    >
                      {updatingId === report.id ? "Saving…" : "Reopen"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
