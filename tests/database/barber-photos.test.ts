import { describe, expect, it } from "vitest";
import { admin, createStudio, join, must, randomUUID, signUp, type Person } from "./helpers";

// A 1x1 PNG.
const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  ),
  (char) => char.charCodeAt(0),
);

async function barber() {
  const studio = await createStudio(`Photo Studio ${randomUUID().slice(0, 8)}`);
  const person = await signUp(`Photo Barber ${randomUUID().slice(0, 6)}`, "barber");
  await join(person, studio.id, "barber");
  return person;
}

const upload = (who: Person, path: string, type = "image/png") =>
  who.client.storage.from("barber-photos").upload(path, PNG, { contentType: type, upsert: true });

async function photoOf(id: string) {
  return must(
    await admin.from("barbers").select("photo_path, photo_updated_at").eq("id", id).single(),
  );
}

describe("barber photos", () => {
  it("lets a barber add, replace and remove their own photo", async () => {
    const me = await barber();
    expect((await upload(me, `${me.id}/profile`)).error).toBeNull();
    const first = await me.client.rpc("set_my_barber_photo", { p_has_photo: true });
    expect(first.error).toBeNull();
    expect(await photoOf(me.id)).toMatchObject({ photo_path: `${me.id}/profile` });

    // Anyone can view it at its public address.
    const {
      data: { publicUrl },
    } = me.client.storage.from("barber-photos").getPublicUrl(`${me.id}/profile`);
    expect((await fetch(publicUrl)).status).toBe(200);

    expect((await upload(me, `${me.id}/profile`)).error).toBeNull();
    const second = await me.client.rpc("set_my_barber_photo", { p_has_photo: true });
    expect(new Date(second.data as string).getTime()).toBeGreaterThan(
      new Date(first.data as string).getTime(),
    );

    expect(
      (await me.client.storage.from("barber-photos").remove([`${me.id}/profile`])).error,
    ).toBeNull();
    expect((await me.client.rpc("set_my_barber_photo", { p_has_photo: false })).error).toBeNull();
    expect(await photoOf(me.id)).toEqual({ photo_path: null, photo_updated_at: null });
  });

  it("keeps everyone else out of a barber's photo", async () => {
    const me = await barber();
    const other = await barber();
    const client = await signUp("Photo Client");
    expect((await upload(other, `${me.id}/profile`)).error).not.toBeNull();
    expect((await upload(client, `${client.id}/profile`)).error).not.toBeNull();
    expect((await upload(me, `${me.id}/other-name`)).error).not.toBeNull();
    expect(
      (await client.client.rpc("set_my_barber_photo", { p_has_photo: true })).error?.message,
    ).toMatch(/Only barbers/);
  });

  it("only accepts images, and only once uploaded", async () => {
    const me = await barber();
    expect(
      (await me.client.rpc("set_my_barber_photo", { p_has_photo: true })).error?.message,
    ).toMatch(/did not upload/);
    expect((await upload(me, `${me.id}/profile`, "text/html")).error).not.toBeNull();
  });
});
