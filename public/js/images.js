import { readExif } from "./geo.js";
import { api } from "./core.js";

// Compresses and uploads one photo. kind: 'submission_plant' | 'list_plant'.
export async function uploadPhoto(kind, ownerId, file) {
	const blob = await compressImage(file);
	const form = new FormData();
	form.set("file", blob, "photo.jpg");
	return api("POST", `/photos/${kind}/${ownerId}`, form);
}

const MAX_SIDE = 1600;
const QUALITY = 0.8;
const MAX_BYTES = 1_500_000;

// Downsizes a photo to a JPEG (the server limit is 3 MB) and applies the EXIF
// orientation. Resizing drops EXIF, so read the position/time first with
// `readPhotoMeta` on the original file.
export async function compressImage(file) {
	let bitmap;
	try {
		bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
	} catch {
		bitmap = await loadViaImg(file);
	}
	let side = MAX_SIDE;
	let quality = QUALITY;
	for (;;) {
		const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(bitmap.width * scale);
		canvas.height = Math.round(bitmap.height * scale);
		canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
		if (!blob) throw new Error("image_encode_failed");
		// Stay under the server limit even when storage falls back to D1 (~1.8 MB).
		if (blob.size <= MAX_BYTES || side <= 640) {
			bitmap.close?.();
			return blob;
		}
		side = Math.round(side * 0.8);
		quality = Math.max(0.6, quality - 0.05);
	}
}

function loadViaImg(file) {
	return new Promise((resolve, reject) => {
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => {
			URL.revokeObjectURL(url);
			resolve(img);
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error("image_decode_failed"));
		};
		img.src = url;
	});
}

export async function readPhotoMeta(file) {
	try {
		return readExif(await file.slice(0, 131072).arrayBuffer());
	} catch {
		return {};
	}
}

// One-shot GPS reading. Rejects if the user denies the permission or no fix arrives.
export function currentPosition() {
	return new Promise((resolve, reject) => {
		if (!navigator.geolocation) return reject(new Error("unsupported"));
		navigator.geolocation.getCurrentPosition(
			(p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy }),
			(err) => reject(err),
			{ enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
		);
	});
}
