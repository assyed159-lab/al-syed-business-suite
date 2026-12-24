export const SUPPORT_TICKET_PAGE_SIZE = 50;

export function getVisibleSupportTickets(tickets, visibleCount = SUPPORT_TICKET_PAGE_SIZE) {
  const records = Array.isArray(tickets) ? tickets : [];
  const numericCount = Number(visibleCount);
  const count = Number.isFinite(numericCount) ? Math.max(0, Math.floor(numericCount)) : SUPPORT_TICKET_PAGE_SIZE;
  return records.slice(0, count);
}

export function mergeSupportTickets(currentTickets, fetchedTickets) {
  const merged = [];
  const seen = new Set();
  const combined = [
    ...(Array.isArray(currentTickets) ? currentTickets : []),
    ...(Array.isArray(fetchedTickets) ? fetchedTickets : [])
  ];

  for (const ticket of combined) {
    if (!ticket || ticket.id == null) continue;
    const id = String(ticket.id);
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(ticket);
  }

  return merged;
}
