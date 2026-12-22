/** "4.6 stars from 12 reviews", or nothing until there are reviews. */
export function ratingSummary(rating: number, count?: number) {
  if (!count || rating <= 0) return null;
  return `${rating.toFixed(1)} stars from ${count} ${count === 1 ? "review" : "reviews"}`;
}
