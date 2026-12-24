function toPakistanBusinessDate(value) {
  const instant = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(instant.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(instant);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));

  // Keep the business calendar day as a local-midnight Date so existing
  // date-range comparisons remain stable on devices in any timezone.
  return new Date(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day)
  );
}

export function getPakistanBusinessToday(now = new Date()) {
  return toPakistanBusinessDate(now);
}

export function getRecordDate(record) {
  // User-entered business dates take precedence for expenses, purchases and
  // supplier payments. Timestamped events use the Pakistan business calendar,
  // even when the device itself is configured for another timezone.
  if (record?.date) {
    const value = String(record.date);
    const match = value.match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
    if (match) {
      return new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3])
      );
    }

    const date = toPakistanBusinessDate(value);
    if (date) return date;
  }

  if (record?.createdAt || record?.created_at) {
    return toPakistanBusinessDate(record.createdAt || record.created_at);
  }

  return null;
}

export function isInRange(record, start, end) {
  const date = getRecordDate(record);
  if (!date) return false;

  return date >= start && date <= end;
}
