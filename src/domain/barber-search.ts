import type { Barber, Studio } from "./models";

/** Extra facts about a barber that only the live app knows. */
export type BarberSearchDetails = {
  barberId: string;
  /** The next time a client could book, or undefined when none in the next 14 days. */
  nextOpenAt?: string;
  serviceNames: string[];
};

export type BarberSort = "soonest" | "rating";

export type BarberSearch = {
  query: string;
  openWithinDays?: number;
  minRating?: number;
  sort: BarberSort;
};

export type BarberResult = {
  barber: Barber;
  studio?: Studio;
  nextOpenAt?: string;
};

/** Lower case, without accents, so "José" matches "jose". */
function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Barbers matching every word of the query in their name, style, shop, address or services,
 * then the filters, sorted. Barbers without an open time sort after those with one.
 */
export function searchBarbers(
  barbers: Barber[],
  studios: Studio[],
  details: BarberSearchDetails[],
  search: BarberSearch,
  now = new Date(),
): BarberResult[] {
  const words = fold(search.query)
    .split(/[\s,]+/)
    .filter(Boolean);
  const byBarber = new Map(details.map((item) => [item.barberId, item]));
  const until =
    search.openWithinDays === undefined
      ? undefined
      : now.getTime() + search.openWithinDays * 24 * 60 * 60 * 1000;

  const results = barbers
    .map((barber) => {
      const studio = studios.find((item) => item.id === barber.studioId);
      const extra = byBarber.get(barber.id);
      const text = fold(
        [
          barber.name,
          barber.specialty,
          studio?.name,
          studio?.address,
          ...(extra?.serviceNames ?? []),
        ]
          .filter(Boolean)
          .join(" "),
      );
      return { barber, studio, nextOpenAt: extra?.nextOpenAt, text };
    })
    .filter((item) => words.every((word) => item.text.includes(word)))
    .filter((item) => {
      if (until === undefined) return true;
      if (!item.nextOpenAt) return false;
      const time = new Date(item.nextOpenAt).getTime();
      return time >= now.getTime() && time <= until;
    })
    .filter((item) => search.minRating === undefined || item.barber.rating >= search.minRating);

  const openTime = (item: { nextOpenAt?: string }) =>
    item.nextOpenAt ? new Date(item.nextOpenAt).getTime() : Number.POSITIVE_INFINITY;
  const byRating = (a: BarberResult, b: BarberResult) =>
    b.barber.rating - a.barber.rating || (b.barber.reviewCount ?? 0) - (a.barber.reviewCount ?? 0);
  const byName = (a: BarberResult, b: BarberResult) => a.barber.name.localeCompare(b.barber.name);

  results.sort((a, b) =>
    search.sort === "rating"
      ? byRating(a, b) || openTime(a) - openTime(b) || byName(a, b)
      : openTime(a) - openTime(b) || byRating(a, b) || byName(a, b),
  );
  return results.map(({ barber, studio, nextOpenAt }) => ({ barber, studio, nextOpenAt }));
}

/** "Next open: Tue 10:30 AM", in the shop's time zone. */
export function nextOpenLabel(nextOpenAt: string | undefined, timeZone?: string) {
  if (!nextOpenAt) return "No open times in the next 2 weeks";
  const date = new Date(nextOpenAt);
  if (Number.isNaN(date.getTime())) return "";
  return `Next open: ${date.toLocaleString(undefined, {
    timeZone,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  })}`;
}
