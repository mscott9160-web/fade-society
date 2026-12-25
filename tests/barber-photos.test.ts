import { describe, expect, it, vi } from "vitest";
import { barberPhotoUrl } from "../src/data/supabase-catalog-repository";
import {
  createSupabasePhotoRepository,
  type PhotoClient,
} from "../src/data/supabase-photo-repository";

function fakeClient() {
  const calls: string[] = [];
  const ok = { data: null, error: null };
  const client: PhotoClient = {
    rpc: vi.fn(async (name: string, args?: Record<string, unknown>) => {
      calls.push(`${name} ${JSON.stringify(args)}`);
      return ok;
    }),
    storage: {
      from: () => ({
        upload: vi.fn(async (path: string, _body: ArrayBuffer, options) => {
          calls.push(`upload ${path} ${options.contentType} ${options.upsert}`);
          return ok;
        }),
        remove: vi.fn(async (paths: string[]) => {
          calls.push(`remove ${paths.join(",")}`);
          return ok;
        }),
      }),
    },
  };
  return { client, calls };
}

describe("barber photos", () => {
  it("builds the public address, changing it when the photo changes", () => {
    expect(barberPhotoUrl("b1/profile", "2026-12-23T10:00:00Z", "https://db.example.co/")).toBe(
      "https://db.example.co/storage/v1/object/public/barber-photos/b1/profile?v=1798020000000",
    );
    expect(barberPhotoUrl(null, null, "https://db.example.co")).toBeUndefined();
  });

  it("uploads to the barber's own place, then records it", async () => {
    const { client, calls } = fakeClient();
    const photos = createSupabasePhotoRepository(client, async () => new ArrayBuffer(10));
    await photos.upload("b1", { uri: "file:///photo.png", mimeType: "image/png" });
    expect(calls).toEqual([
      "upload b1/profile image/png true",
      'set_my_barber_photo {"p_has_photo":true}',
    ]);
  });

  it("refuses other file types and photos over 5 MB before uploading", async () => {
    const { client, calls } = fakeClient();
    const big = createSupabasePhotoRepository(client, async () => new ArrayBuffer(6 * 1024 * 1024));
    await expect(big.upload("b1", { uri: "x", mimeType: "image/gif" })).rejects.toThrow(
      "JPEG, PNG or WebP",
    );
    await expect(big.upload("b1", { uri: "x", mimeType: "image/jpeg" })).rejects.toThrow("5 MB");
    expect(calls).toEqual([]);
  });

  it("removes the photo from the profile first, then the file", async () => {
    const { client, calls } = fakeClient();
    await createSupabasePhotoRepository(client).remove("b1");
    expect(calls).toEqual(['set_my_barber_photo {"p_has_photo":false}', "remove b1/profile"]);
  });
});
