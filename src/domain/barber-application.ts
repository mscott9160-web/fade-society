/** One row of the services list on the application form, as typed. */
export type ServiceRow = { name: string; minutes: string; price: string };

export type ApplicationService = { name: string; minutes: number; price_cents: number };

/** "$25", "25.50" or "25" → cents; null when it is not a price. */
export function parsePrice(text: string): number | null {
  const clean = text.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

/**
 * Turns the typed services into what the database expects, skipping fully empty rows, or
 * says what to fix. The database checks the same limits again.
 */
export function parseServiceRows(
  rows: ServiceRow[],
): { services: ApplicationService[] } | { error: string } {
  const filled = rows.filter((row) => row.name.trim() || row.minutes.trim() || row.price.trim());
  if (filled.length === 0) return { error: "Add at least one service." };
  if (filled.length > 8) return { error: "List up to 8 services. You can add more later." };
  const services: ApplicationService[] = [];
  for (const row of filled) {
    const name = row.name.trim();
    if (name.length < 2 || name.length > 60)
      return { error: "Give each service a name of 2 to 60 characters." };
    const minutes = Number(row.minutes.trim());
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480)
      return { error: `Enter how many minutes "${name}" takes (5 to 480).` };
    const price = parsePrice(row.price);
    if (price === null || price > 100000)
      return { error: `Enter a price for "${name}", such as 35 or 35.50.` };
    services.push({ name, minutes, price_cents: price });
  }
  return { services };
}

/** The phone's time zone, such as "America/Chicago". */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}
