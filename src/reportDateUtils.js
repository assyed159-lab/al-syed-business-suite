export function getRecordDate(record) {
  // User-entered business dates take precedence for expenses, purchases and
  // supplier payments; createdAt remains the fallback for timestamped events.
  if (record?.date) {
    const value = String(record.date);
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      return new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3])
      );
    }

    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }

  if (record?.createdAt || record?.created_at) {
    const date = new Date(record.createdAt || record.created_at);
    if (!Number.isNaN(date.getTime())) return date;
  }

  return null;
}

export function isInRange(record, start, end) {
  const date = getRecordDate(record);
  if (!date) return false;

  const day = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );

  return day >= start && day <= end;
}
