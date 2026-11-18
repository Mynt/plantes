import type { Env } from "./types.ts";

// Photos live in R2 when the bucket is bound, otherwise in D1 (photo_blobs).
// `photos.r2_key` starts with "d1:" for blobs stored in D1, so both can coexist
// and be moved to R2 later (see POST /api/sysadmin/photos-to-r2).
export const D1_PREFIX = "d1:";
export const D1_MAX_BYTES = 1_800_000;

export const isD1Key = (key: string) => key.startsWith(D1_PREFIX);
export const maxPhotoBytes = (env: Env) => (env.PHOTOS ? 3 * 1024 * 1024 : D1_MAX_BYTES);

// Statements that persist a new photo (R2 object first, then DB rows).
export async function storePhoto(
	env: Env,
	photo: { id: string; key: string; type: string; bytes: ArrayBuffer },
	insertRow: (storedKey: string) => D1PreparedStatement,
) {
	if (env.PHOTOS) {
		await env.PHOTOS.put(photo.key, photo.bytes, { httpMetadata: { contentType: photo.type } });
		await insertRow(photo.key).run();
		return;
	}
	await env.DB.batch([
		insertRow(D1_PREFIX + photo.id),
		env.DB.prepare("INSERT INTO photo_blobs (photo_id, data) VALUES (?, ?)").bind(photo.id, photo.bytes),
	]);
}

// D1 returns BLOB columns as plain number arrays.
export const blobBytes = (data: ArrayBuffer | number[]) =>
	data instanceof ArrayBuffer ? new Uint8Array(data) : Uint8Array.from(data);

export async function readPhoto(
	env: Env,
	photoId: string,
	key: string,
): Promise<ReadableStream | Uint8Array | null> {
	if (isD1Key(key)) {
		const row = await env.DB.prepare("SELECT data FROM photo_blobs WHERE photo_id = ?")
			.bind(photoId)
			.first<{ data: ArrayBuffer | number[] }>();
		return row ? blobBytes(row.data) : null;
	}
	const obj = await env.PHOTOS?.get(key);
	return obj?.body ?? null;
}

// Removes R2 objects; D1 blobs go away with their `photos` row (ON DELETE CASCADE).
export async function deleteStored(env: Env, keys: string[]) {
	const r2Keys = keys.filter((k) => !isD1Key(k));
	if (env.PHOTOS && r2Keys.length) await env.PHOTOS.delete(r2Keys);
}
