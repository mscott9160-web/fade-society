import { getSupabaseClient } from "./supabase-client";

export type PickedPhoto = { uri: string; mimeType?: string | null };

type Result = PromiseLike<{ data: unknown; error: { message: string } | null }>;
export type PhotoClient = {
  rpc: (name: string, args?: Record<string, unknown>) => Result;
  storage: {
    from: (bucket: string) => {
      upload: (
        path: string,
        body: ArrayBuffer,
        options: { contentType: string; upsert: boolean },
      ) => Result;
      remove: (paths: string[]) => Result;
    };
  };
};

const BUCKET = "barber-photos";
const TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

function check(result: { error: { message: string } | null }, fallback: string) {
  if (result.error) throw new Error(result.error.message || fallback);
}

/** A barber's own profile photo: barber-photos/<their id>/profile. */
export function createSupabasePhotoRepository(
  client: PhotoClient | null = getSupabaseClient() as unknown as PhotoClient | null,
  readFile: (uri: string) => Promise<ArrayBuffer> = async (uri) => (await fetch(uri)).arrayBuffer(),
) {
  const supabase = () => {
    if (!client) throw new Error("Photos need the live app.");
    return client;
  };
  return {
    upload: async (barberId: string, photo: PickedPhoto) => {
      const contentType = photo.mimeType ?? "image/jpeg";
      if (!TYPES.includes(contentType)) throw new Error("Choose a JPEG, PNG or WebP photo.");
      const body = await readFile(photo.uri);
      if (body.byteLength > MAX_PHOTO_BYTES) throw new Error("Choose a photo under 5 MB.");
      check(
        await supabase()
          .storage.from(BUCKET)
          .upload(`${barberId}/profile`, body, { contentType, upsert: true }),
        "The photo could not be uploaded.",
      );
      check(await supabase().rpc("set_my_barber_photo", { p_has_photo: true }), "");
    },
    remove: async (barberId: string) => {
      check(await supabase().rpc("set_my_barber_photo", { p_has_photo: false }), "");
      // The file goes after the profile stops pointing at it; a leftover file is harmless.
      await supabase()
        .storage.from(BUCKET)
        .remove([`${barberId}/profile`]);
    },
  };
}
