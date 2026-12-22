import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { getDataMode } from "@/data/supabase-client";
import { createSupabaseRepositories } from "@/data/repository-factory";
import type { MyReview } from "@/data/supabase-review-repository";

/**
 * The signed-in client's reviews by booking id, reloaded whenever the screen comes back into
 * view (so a review just written shows). Empty in demo mode.
 */
export function useMyReviews(): Map<string, MyReview> {
  const [reviews, setReviews] = useState<Map<string, MyReview>>(new Map());
  useFocusEffect(
    useCallback(() => {
      if (getDataMode() !== "supabase") return;
      let active = true;
      createSupabaseRepositories()
        .review.listMyReviews()
        .then((list) => {
          if (active) setReviews(new Map(list.map((review) => [review.bookingId, review])));
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, []),
  );
  return reviews;
}
