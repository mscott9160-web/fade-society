import { describe, expect, it, vi } from "vitest";
import {
  createSupabaseReviewRepository,
  type ReviewClient,
} from "../src/data/supabase-review-repository";
import { ratingSummary } from "../src/domain/rating";

vi.mock("@/data/supabase-client", () => ({ getSupabaseClient: () => null }));

function makeClient(data: unknown = null, error: { message: string } | null = null) {
  const rpc = vi.fn(async (_name: string, _args?: unknown) => ({ data, error }));
  return { client: { rpc } as unknown as ReviewClient, rpc };
}

describe("review repository", () => {
  it("submits a rating, dropping an empty comment", async () => {
    const { client, rpc } = makeClient("review-1");
    await createSupabaseReviewRepository(client).submitReview("booking-1", 5, "   ");
    expect(rpc).toHaveBeenCalledWith("submit_review", {
      p_booking_id: "booking-1",
      p_rating: 5,
      p_comment: null,
    });
  });

  it("maps a barber's reviews", async () => {
    const { client, rpc } = makeClient([
      {
        id: "r1",
        rating: 4,
        comment: null,
        reviewer: "Alex S.",
        created_at: "2027-01-02T00:00:00Z",
        reply: "Thanks",
        replied_at: "2027-01-03T00:00:00Z",
        mine: null,
      },
    ]);
    expect(await createSupabaseReviewRepository(client).listBarberReviews("barber-1")).toEqual([
      {
        id: "r1",
        rating: 4,
        comment: undefined,
        reviewer: "Alex S.",
        createdAt: "2027-01-02T00:00:00Z",
        reply: "Thanks",
        repliedAt: "2027-01-03T00:00:00Z",
        mine: false,
      },
    ]);
    expect(rpc).toHaveBeenCalledWith("list_barber_reviews", {
      p_barber_id: "barber-1",
      p_limit: 20,
    });
  });

  it("replies, reports and lists the client's own reviews", async () => {
    const { client, rpc } = makeClient([
      { id: "r1", booking_id: "b1", rating: 5, comment: "Great", reply: null },
    ]);
    const reviews = createSupabaseReviewRepository(client);
    await reviews.replyToReview("r1", " ");
    await reviews.reportReview("r1", "spam");
    expect(await reviews.listMyReviews()).toEqual([
      { id: "r1", bookingId: "b1", rating: 5, comment: "Great", reply: undefined },
    ]);
    expect(rpc).toHaveBeenNthCalledWith(1, "reply_to_review", { p_review_id: "r1", p_reply: null });
    expect(rpc).toHaveBeenNthCalledWith(2, "report_review", {
      p_review_id: "r1",
      p_reason: "spam",
      p_details: null,
    });
  });

  it("passes on the database's explanation", async () => {
    const { client } = makeClient(null, { message: "Choose 1 to 5 stars." });
    await expect(createSupabaseReviewRepository(client).submitReview("b", 9)).rejects.toThrow(
      "Choose 1 to 5 stars.",
    );
  });
});

describe("rating summary", () => {
  it("says nothing until there are reviews", () => {
    expect(ratingSummary(0, 0)).toBeNull();
    expect(ratingSummary(4.5, undefined)).toBeNull();
  });
  it("names the average and how many reviews it comes from", () => {
    expect(ratingSummary(5, 1)).toBe("5.0 stars from 1 review");
    expect(ratingSummary(4.25, 12)).toBe("4.3 stars from 12 reviews");
  });
});
