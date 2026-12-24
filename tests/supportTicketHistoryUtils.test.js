import test from "node:test";
import assert from "node:assert/strict";
import { getVisibleSupportTickets, SUPPORT_TICKET_PAGE_SIZE } from "../src/supportTicketHistoryUtils.js";

test("support ticket history reveals all tickets in bounded pages", () => {
  const tickets = Array.from({ length: 135 }, (_, id) => ({ id }));
  assert.equal(SUPPORT_TICKET_PAGE_SIZE, 50);
  assert.equal(getVisibleSupportTickets(tickets).length, 50);
  assert.equal(getVisibleSupportTickets(tickets, 100).length, 100);
  assert.equal(getVisibleSupportTickets(tickets, 150).length, 135);
  assert.equal(getVisibleSupportTickets(tickets, 150)[134].id, 134);
});

test("support ticket history handles empty and invalid page values", () => {
  assert.deepEqual(getVisibleSupportTickets(null), []);
  assert.deepEqual(getVisibleSupportTickets([1, 2, 3], -1), []);
  assert.deepEqual(getVisibleSupportTickets([1, 2, 3], 0), []);
  assert.deepEqual(getVisibleSupportTickets([1, 2, 3], "invalid"), [1, 2, 3]);
});

test("late support history fetch does not overwrite a newly submitted ticket", async () => {
  const { mergeSupportTickets } = await import("../src/supportTicketHistoryUtils.js");
  const created = { id: "new", subject: "Just submitted" };
  const fetched = [{ id: "old", subject: "Earlier ticket" }, { id: "new", subject: "Just submitted from server" }];
  const merged = mergeSupportTickets([created], fetched);
  assert.deepEqual(merged.map(ticket => ticket.id), ["new", "old"]);
  assert.equal(merged[0].subject, "Just submitted");
});
