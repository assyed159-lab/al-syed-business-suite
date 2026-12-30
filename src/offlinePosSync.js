import { buildOfflinePosReplayPayload, isRetryableOfflineSyncError } from "./offlinePosUtils.js";

/**
 * Replay pending outbox rows in creation order after reconnect.
 * All storage and network dependencies are injected for deterministic tests.
 * This runner is not wired into the app until the server RPC is deployed.
 */
export async function syncOfflinePosOutbox({
  expectedContext,
  getCurrentContext,
  isOnline,
  listSales,
  updateSaleStatus,
  commitSale
}) {
  if (!expectedContext?.businessId || !expectedContext?.branchId || !expectedContext?.userId) {
    throw new Error("Offline POS sync requires business, branch and user identity.");
  }
  const matchesExpected = context =>
    context?.businessId === expectedContext.businessId &&
    context?.branchId === expectedContext.branchId &&
    context?.userId === expectedContext.userId &&
    context?.online === true;

  if (isOnline !== true || !matchesExpected(getCurrentContext())) {
    return { synced: 0, conflicts: 0, retryable: 0, stopped: "offline-or-identity-changed" };
  }

  const rows = await listSales({
    businessId: expectedContext.businessId,
    branchId: expectedContext.branchId,
    userId: expectedContext.userId,
    statuses: ["pending", "syncing"]
  });

  const summary = { synced: 0, conflicts: 0, retryable: 0, stopped: null };
  for (const row of rows) {
    if (!matchesExpected(getCurrentContext())) {
      summary.stopped = "identity-changed";
      break;
    }
    if (row.businessId !== expectedContext.businessId ||
        row.branchId !== expectedContext.branchId ||
        row.userId !== expectedContext.userId ||
        !["pending", "syncing"].includes(row.status)) {
      continue;
    }

    const scope = {
      id: row.id,
      businessId: row.businessId,
      branchId: row.branchId,
      userId: row.userId
    };
    await updateSaleStatus(scope, { status: "syncing", incrementAttempt: true });

    // The account or branch can change while IndexedDB marks the row as
    // syncing. Revalidate immediately before sending the request so a queued
    // sale is never submitted with a newly selected account's session.
    if (!matchesExpected(getCurrentContext())) {
      await updateSaleStatus(scope, {
        status: "pending",
        lastError: "Replay paused because the active business, branch, or user changed."
      });
      summary.stopped = "identity-changed";
      break;
    }

    try {
      const payload = buildOfflinePosReplayPayload(row);
      const result = await commitSale({
        businessId: row.businessId,
        idempotencyKey: row.id,
        payload
      });
      if (!result?.success || !result?.sale_id || !result?.invoice_number) {
        throw new Error("Cloud database did not confirm the offline sale.");
      }
      // Mark with the original outbox identity even if the user switches
      // accounts while the request is in flight. The idempotency key makes
      // a retry safe if this local status update itself fails.
      await updateSaleStatus(scope, {
        status: "synced",
        serverSaleId: result.sale_id,
        invoiceNumber: result.invoice_number
      });
      summary.synced += 1;
    } catch (error) {
      const retryable = isRetryableOfflineSyncError(error);
      await updateSaleStatus(scope, {
        status: retryable ? "pending" : "conflict",
        lastError: error?.message || String(error)
      });
      summary[retryable ? "retryable" : "conflicts"] += 1;
      if (retryable) {
        summary.stopped = "retryable-error";
        break;
      }
    }
  }
  return summary;
}
