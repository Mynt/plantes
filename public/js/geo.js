// Pure helpers (no DOM) so they can be unit-tested with `node --test`.

const inRange = (lat, lng) =>
	Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

// Accepts "41.0642, 1.0551", "41.0642 1.0551", a Google Maps URL (@lat,lng,
// !3dLAT!4dLNG, ?q=lat,lng, ll=lat,lng) or an Apple Maps URL (ll=, q=, sll=).
// Short links (maps.app.goo.gl, maps.apple/p/...) carry no coordinates.
export function parseCoordinates(input) {
	if (typeof input !== "string") return null;
	let text = input.trim();
	try {
		text = decodeURIComponent(text);
	} catch {
		// keep the raw text
	}
	const patterns = [
		/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
		/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
		/[?&](?:q|ll|sll|query|center)=(-?\d+(?:\.\d+)?)[, +]+(-?\d+(?:\.\d+)?)/,
		/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/,
	];
	for (const re of patterns) {
		const m = text.match(re);
		if (m) {
			const lat = Number(m[1]);
			const lng = Number(m[2]);
			if (inRange(lat, lng)) return { lat, lng };
		}
	}
	return null;
}

const rational = (view, offset, little) => {
	const num = view.getUint32(offset, little);
	const den = view.getUint32(offset + 4, little);
	return den === 0 ? 0 : num / den;
};

function readAscii(view, offset, length) {
	let s = "";
	for (let i = 0; i < length && view.getUint8(offset + i) !== 0; i++) s += String.fromCharCode(view.getUint8(offset + i));
	return s;
}

// Reads GPS position and capture time from the EXIF block of a JPEG.
// Input: ArrayBuffer with at least the first ~64 KB of the file.
export function readExif(buffer) {
	const view = new DataView(buffer);
	if (view.byteLength < 12 || view.getUint16(0) !== 0xffd8) return {};
	let offset = 2;
	while (offset + 4 < view.byteLength) {
		const marker = view.getUint16(offset);
		const size = view.getUint16(offset + 2);
		if (marker === 0xffe1 && view.getUint32(offset + 4) === 0x45786966) {
			return parseTiff(view, offset + 10);
		}
		if ((marker & 0xff00) !== 0xff00 || size < 2) break;
		offset += 2 + size;
	}
	return {};
}

function parseTiff(view, base) {
	const little = view.getUint16(base) === 0x4949;
	if (view.getUint16(base + 2, little) !== 42) return {};
	const readIfd = (ifdOffset) => {
		const entries = new Map();
		const start = base + ifdOffset;
		if (start + 2 > view.byteLength) return entries;
		const count = view.getUint16(start, little);
		for (let i = 0; i < count; i++) {
			const e = start + 2 + i * 12;
			if (e + 12 > view.byteLength) break;
			entries.set(view.getUint16(e, little), {
				type: view.getUint16(e + 2, little),
				count: view.getUint32(e + 4, little),
				valueOffset: e + 8,
			});
		}
		return entries;
	};
	const dataOffset = (entry, unit) =>
		entry.count * unit > 4 ? base + view.getUint32(entry.valueOffset, little) : entry.valueOffset;

	const result = {};
	const ifd0 = readIfd(view.getUint32(base + 4, little));

	const exifPtr = ifd0.get(0x8769);
	if (exifPtr) {
		const exif = readIfd(view.getUint32(exifPtr.valueOffset, little));
		const original = exif.get(0x9003) ?? exif.get(0x9004);
		if (original && original.type === 2) {
			// "YYYY:MM:DD HH:MM:SS" (local time, no zone)
			const raw = readAscii(view, dataOffset(original, 1), original.count);
			const m = raw.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
			if (m) result.takenAt = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
		}
	}

	const gpsPtr = ifd0.get(0x8825);
	if (gpsPtr) {
		const gps = readIfd(view.getUint32(gpsPtr.valueOffset, little));
		const coord = (entry) => {
			if (!entry || entry.type !== 5 || entry.count < 3) return null;
			const at = dataOffset(entry, 8);
			return rational(view, at, little) + rational(view, at + 8, little) / 60 + rational(view, at + 16, little) / 3600;
		};
		const refOf = (entry) => (entry ? readAscii(view, entry.valueOffset, 1) : "");
		let lat = coord(gps.get(2));
		let lng = coord(gps.get(4));
		if (lat !== null && lng !== null) {
			if (refOf(gps.get(1)) === "S") lat = -lat;
			if (refOf(gps.get(3)) === "W") lng = -lng;
			if (inRange(lat, lng) && !(lat === 0 && lng === 0)) result.position = { lat, lng };
		}
	}
	return result;
}

export const mapsLink = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`;
