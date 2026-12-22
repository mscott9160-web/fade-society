import { getSupabaseClient } from "./supabase-client";
import type { ReportReason } from "./supabase-safety-repository";

export type BarberReview = {
  id: string;
  rating: number;
  comment?: string;
  /** First name and initial, e.g. "Alex S." */
  reviewer: string;
  createdAt: string;
  reply?: string;
  repliedAt?: string;
  /** Written by the signed-in person. */
  mine: boolean;
};

export type MyReview = {
  id: string;
  bookingId: string;
  rating: number;
  comment?: string;
  reply?: string;
};

export type ReviewRepository = {
  /** Creates or updates the signed-in client's review of a completed visit. */
  submitReview: (bookingId: string, rating: number, comment?: string) => Promise<void>;
  listMyReviews: () => Promise<MyReview[]>;
  listBarberReviews: (barberId: string, limit?: number) => Promise<BarberReview[]>;
  /** The reviewed barber's public answer; empty removes it. */
  replyToReview: (reviewId: string, reply: string) => Promise<void>;
  /** The reviewed barber asks the team to look at a review. */
  reportReview: (reviewId: string, reason: ReportReason, details?: string) => Promise<void>;
};

type RpcResult = PromiseLike<{ data: unknown; error: { message: string } | null }>;
export type ReviewClient = { rpc: (name: string, args?: Record<string, unknown>) => RpcResult };

type BarberReviewRow = {
  id: string;
  rating: number;
  comment: string | null;
  reviewer: string;
  created_at: string;
  reply: string | null;
  replied_at: string | null;
  mine: boolean | null;
};

type MyReviewRow = {
  id: string;
  booking_id: string;
  rating: number;
  comment: string | null;
  reply: string | null;
};

export function createSupabaseReviewRepository(client?: ReviewClient | null): ReviewRepository {
  const configured =
    client === undefined ? (getSupabaseClient() as unknown as ReviewClient | null) : client;
  const call = async (name: string, args?: Record<string, unknown>) => {
    if (!configured) throw new Error("Supabase is not configured");
    const result = await configured.rpc(name, args);
    if (result.error) throw new Error(result.error.message);
    return result.data;
  };
  const text = (value?: string) => value?.trim() || null;

  return {
    submitReview: async (bookingId, rating, comment) => {
      await call("submit_review", {
        p_booking_id: bookingId,
        p_rating: rating,
        p_comment: text(comment),
      });
    },
    listMyReviews: async () =>
      (((await call("list_my_reviews")) ?? []) as MyReviewRow[]).map((row) => ({
        id: row.id,
        bookingId: row.booking_id,
        rating: row.rating,
        comment: row.comment ?? undefined,
        reply: row.reply ?? undefined,
      })),
    listBarberReviews: async (barberId, limit = 20) =>
      (
        ((await call("list_barber_reviews", {
          p_barber_id: barberId,
          p_limit: limit,
        })) ?? []) as BarberReviewRow[]
      ).map((row) => ({
        id: row.id,
        rating: row.rating,
        comment: row.comment ?? undefined,
        reviewer: row.reviewer,
        createdAt: row.created_at,
        reply: row.reply ?? undefined,
        repliedAt: row.replied_at ?? undefined,
        mine: row.mine === true,
      })),
    replyToReview: async (reviewId, reply) => {
      await call("reply_to_review", { p_review_id: reviewId, p_reply: text(reply) });
    },
    reportReview: async (reviewId, reason, details) => {
      await call("report_review", {
        p_review_id: reviewId,
        p_reason: reason,
        p_details: text(details),
      });
    },
  };
}
