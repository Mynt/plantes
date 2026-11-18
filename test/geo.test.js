import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCoordinates, readExif } from "../public/js/geo.js";

test("parseCoordinates: plain pairs", () => {
	assert.deepEqual(parseCoordinates("41.0642, 1.0551"), { lat: 41.0642, lng: 1.0551 });
	assert.deepEqual(parseCoordinates("  -33.86  151.21 "), { lat: -33.86, lng: 151.21 });
	assert.equal(parseCoordinates("91, 10"), null);
	assert.equal(parseCoordinates("hola"), null);
});

test("parseCoordinates: Google Maps URLs", () => {
	assert.deepEqual(parseCoordinates("https://www.google.com/maps/@41.0642,1.0551,17z"), { lat: 41.0642, lng: 1.0551 });
	assert.deepEqual(parseCoordinates("https://www.google.com/maps/place/X/data=!3d41.1!4d1.2"), { lat: 41.1, lng: 1.2 });
	assert.deepEqual(parseCoordinates("https://www.google.com/maps?q=41.0642,1.0551"), { lat: 41.0642, lng: 1.0551 });
	assert.deepEqual(parseCoordinates("https://www.google.com/maps/search/?api=1&query=41.0642%2C1.0551"), { lat: 41.0642, lng: 1.0551 });
});

test("parseCoordinates: Apple Maps URLs", () => {
	assert.deepEqual(parseCoordinates("https://maps.apple.com/?ll=41.0642,1.0551&q=Plant"), { lat: 41.0642, lng: 1.0551 });
	assert.equal(parseCoordinates("https://maps.app.goo.gl/AbCdEf"), null);
});

// Builds a tiny big-endian JPEG whose EXIF holds a GPS position and a capture time.
function exifJpeg({ latRef, lat, lngRef, lng, when }) {
	const dms = ([d, m, s]) => [d, 1, m, 1, s * 100, 100];
	const ifd0Entries = 2;
	const tiff = [];
	const u16 = (v) => tiff.push((v >> 8) & 255, v & 255);
	const u32 = (v) => tiff.push((v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255);
	// header
	tiff.push(0x4d, 0x4d);
	u16(42);
	u32(8);
	// IFD0 at 8: exif ptr (0x8769) -> exifIfd, gps ptr (0x8825) -> gpsIfd
	const exifIfd = 8 + 2 + ifd0Entries * 12 + 4;
	const gpsIfd = exifIfd + 2 + 12 + 4 + 20;
	u16(ifd0Entries);
	u16(0x8769); u16(4); u32(1); u32(exifIfd);
	u16(0x8825); u16(4); u32(1); u32(gpsIfd);
	u32(0);
	// Exif IFD: DateTimeOriginal (ascii, 20 bytes) stored right after the IFD
	u16(1);
	u16(0x9003); u16(2); u32(20); u32(exifIfd + 2 + 12 + 4);
	u32(0);
	for (const ch of `${when}\0`) tiff.push(ch.charCodeAt(0));
	// GPS IFD: 4 entries, values stored after it
	const valuesAt = gpsIfd + 2 + 4 * 12 + 4;
	u16(4);
	u16(1); u16(2); u32(2); tiff.push(latRef.charCodeAt(0), 0, 0, 0);
	u16(2); u16(5); u32(3); u32(valuesAt);
	u16(3); u16(2); u32(2); tiff.push(lngRef.charCodeAt(0), 0, 0, 0);
	u16(4); u16(5); u32(3); u32(valuesAt + 24);
	u32(0);
	for (const v of [...dms(lat), ...dms(lng)]) u32(v);

	const header = [0xff, 0xd8, 0xff, 0xe1];
	const length = 2 + 6 + tiff.length;
	header.push((length >> 8) & 255, length & 255, 0x45, 0x78, 0x69, 0x66, 0, 0);
	return Uint8Array.from([...header, ...tiff, 0xff, 0xd9]).buffer;
}

test("readExif: GPS position and capture time", () => {
	const buf = exifJpeg({ latRef: "N", lat: [41, 3, 51.12], lngRef: "E", lng: [1, 3, 18.36], when: "2026:11:05 10:30:15" });
	const meta = readExif(buf);
	assert.ok(Math.abs(meta.position.lat - 41.0642) < 0.0001);
	assert.ok(Math.abs(meta.position.lng - 1.0551) < 0.0001);
	assert.equal(meta.takenAt, "2026-11-05T10:30:15");
});

test("readExif: southern/western hemispheres and non-EXIF input", () => {
	const buf = exifJpeg({ latRef: "S", lat: [33, 51, 36], lngRef: "W", lng: [70, 40, 0], when: "2026:01:01 00:00:00" });
	const { position } = readExif(buf);
	assert.ok(position.lat < 0 && position.lng < 0);
	assert.deepEqual(readExif(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]).buffer), {});
});
