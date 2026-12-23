import { describe, expect, it } from "vitest";
import {
  admin,
  createStudio,
  join,
  must,
  openSlot,
  randomUUID,
  signUp,
  signedOut,
  type Person,
} from "./helpers";

async function shop() {
  const studio = await createStudio(`Review Studio ${randomUUID().slice(0, 8)}`);
  const barber = await signUp("Review Barber", "barber");
  await join(barber, studio.id, "barber");
  return { studio, barber };
}

/** A booking by client with barber, marked completed unless told otherwise. */
async function visit(
  { studio, barber }: Awaited<ReturnType<typeof shop>>,
  client: Person,
  completed = true,
) {
  const slot = await openSlot(barber.id);
  const booking = await client.bookings.create(
    client.id,
    { serviceId: studio.serviceId, barberId: barber.id, startsAt: slot.start },
    randomUUID(),
  );
  if (completed)
    must(
      await admin
        .from("bookings")
        .update({ status: "completed" })
        .eq("id", booking.id)
        .select("id"),
    );
  return booking.id;
}

async function rpc(who: Person, name: string, args: Record<string, unknown> = {}) {
  const { data, error } = await who.client.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

const review = (who: Person, bookingId: string, rating: number, comment?: string) =>
  rpc(who, "submit_review", { p_booking_id: bookingId, p_rating: rating, p_comment: comment });

async function score(barberId: string) {
  return must(
    await admin.from("barbers").select("rating_average, rating_count").eq("id", barberId).single(),
  );
}

type Listed = {
  id: string;
  rating: number;
  comment: string | null;
  reviewer: string;
  reply: string | null;
  mine: boolean;
};
const listFor = async (who: Person, barberId: string) =>
  (await rpc(who, "list_barber_reviews", { p_barber_id: barberId })) as Listed[];

describe("leaving a review", () => {
  it("is only for the client's own completed visit", async () => {
    const place = await shop();
    const client = await signUp("Early Client");
    const stranger = await signUp("Other Client");
    const upcoming = await visit(place, client, false);
    const done = await visit(place, client);

    await expect(review(client, upcoming, 5)).rejects.toThrow("marks it completed");
    await expect(review(stranger, done, 5)).rejects.toThrow("could not be found");
    await expect(review(client, done, 6)).rejects.toThrow("1 to 5 stars");
    await expect(review(client, done, 0)).rejects.toThrow("1 to 5 stars");
    await expect(review(client, done, 4, "x".repeat(501))).rejects.toThrow("500 characters");
    const { error } = await signedOut.rpc("submit_review", { p_booking_id: done, p_rating: 5 });
    expect(error).not.toBeNull();
  });

  it("keeps one review per visit, which the client can change", async () => {
    const place = await shop();
    const client = await signUp("Changing Mind");
    const done = await visit(place, client);

    const first = await review(client, done, 5, "  Great fade  ");
    const second = await review(client, done, 3, "Fine, ran late");
    expect(second).toBe(first);

    const mine = (await rpc(client, "list_my_reviews")) as {
      booking_id: string;
      rating: number;
      comment: string;
    }[];
    expect(mine).toEqual([
      expect.objectContaining({ booking_id: done, rating: 3, comment: "Fine, ran late" }),
    ]);
    expect(await score(place.barber.id)).toEqual({ rating_average: 3, rating_count: 1 });
  });

  it("keeps the barber's average and count current", async () => {
    const place = await shop();
    const ann = await signUp("Ann Lee");
    const bo = await signUp("Bo");
    await review(ann, await visit(place, ann), 5);
    await review(bo, await visit(place, bo), 4);
    await review(ann, await visit(place, ann), 4);

    // Each client counts once, with their latest review (update 0034): Ann 4, Bo 4.
    expect(await score(place.barber.id)).toEqual({ rating_average: 4, rating_count: 2 });
  });
});

describe("showing reviews", () => {
  it("shows newest first with a first name and initial, to signed-in people only", async () => {
    const place = await shop();
    const client = await signUp("Jamie Rivera Cruz");
    const reader = await signUp("Reader");
    await review(client, await visit(place, client), 5, "Best cut in town");

    const seen = await listFor(reader, place.barber.id);
    expect(seen).toEqual([
      expect.objectContaining({
        rating: 5,
        comment: "Best cut in town",
        reviewer: "Jamie R.",
        mine: false,
      }),
    ]);
    expect((await listFor(client, place.barber.id))[0].mine).toBe(true);
    const { error } = await signedOut.rpc("list_barber_reviews", { p_barber_id: place.barber.id });
    expect(error).not.toBeNull();
    expect(must(await client.client.from("reviews").select("id"))).toEqual([]);
  });

  it("leaves out reviews the team hid, and their stars", async () => {
    const place = await shop();
    const kind = await signUp("Kind Client");
    const rude = await signUp("Rude Client");
    await review(kind, await visit(place, kind), 5);
    const hiddenId = await review(rude, await visit(place, rude), 1, "Abusive words");

    must(await admin.from("reviews").update({ hidden: true }).eq("id", hiddenId).select("id"));
    expect((await listFor(kind, place.barber.id)).map((item) => item.id)).not.toContain(hiddenId);
    expect(await score(place.barber.id)).toEqual({ rating_average: 5, rating_count: 1 });
  });

  it("removes a client's reviews when they delete their account", async () => {
    const place = await shop();
    const leaving = await signUp("Leaving Client");
    await review(leaving, await visit(place, leaving), 2);
    expect(await score(place.barber.id)).toEqual({ rating_average: 2, rating_count: 1 });

    await rpc(leaving, "delete_my_account");
    expect(await score(place.barber.id)).toEqual({ rating_average: null, rating_count: 0 });
  });
});

describe("the barber's side", () => {
  it("lets only the reviewed barber reply, change or remove the reply", async () => {
    const place = await shop();
    const other = await shop();
    const client = await signUp("Reply Client");
    const reviewId = await review(client, await visit(place, client), 4, "Good");

    await expect(
      rpc(other.barber, "reply_to_review", { p_review_id: reviewId, p_reply: "Hi" }),
    ).rejects.toThrow("Only the barber who was reviewed");
    await expect(
      rpc(client, "reply_to_review", { p_review_id: reviewId, p_reply: "Me too" }),
    ).rejects.toThrow("Only the barber who was reviewed");

    await rpc(place.barber, "reply_to_review", { p_review_id: reviewId, p_reply: " Thanks! " });
    expect((await listFor(client, place.barber.id))[0].reply).toBe("Thanks!");
    await rpc(place.barber, "reply_to_review", { p_review_id: reviewId, p_reply: "" });
    expect((await listFor(client, place.barber.id))[0].reply).toBeNull();
  });

  it("lets the barber report a review but never delete or change it", async () => {
    const place = await shop();
    const client = await signUp("Harsh Client");
    const reviewId = await review(client, await visit(place, client), 1, "Terrible person");

    const reportId = await rpc(place.barber, "report_review", {
      p_review_id: reviewId,
      p_reason: "harassment",
    });
    expect(
      must(
        await admin
          .from("reports")
          .select("review_id, reported_user_id, message_body")
          .eq("id", reportId)
          .single(),
      ),
    ).toEqual({
      review_id: reviewId,
      reported_user_id: client.id,
      message_body: "1 stars: Terrible person",
    });
    await expect(
      rpc(client, "report_review", { p_review_id: reviewId, p_reason: "spam" }),
    ).rejects.toThrow("Only the barber who was reviewed");

    // No way to remove or rewrite it directly.
    await place.barber.client.from("reviews").delete().eq("id", reviewId);
    await place.barber.client.from("reviews").update({ rating: 5 }).eq("id", reviewId);
    await place.barber.client
      .from("barbers")
      .update({ rating_average: 5 })
      .eq("id", place.barber.id);
    expect(must(await admin.from("reviews").select("rating").eq("id", reviewId).single())).toEqual({
      rating: 1,
    });
    expect(await score(place.barber.id)).toEqual({ rating_average: 1, rating_count: 1 });
  });
});
