/**
 * Client-side photo preparation: read the EXIF, downscale, upload small.
 *
 * Phone photos are 3-8MB. Shrinking them in the browser makes uploads survive
 * bar wifi and keeps a full 1000 beers inside Supabase's free storage tier.
 */

const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.82;

export type PreparedPhoto = {
  blob: Blob;
  extension: string;
  /** Timestamp read from the photo's EXIF, if it had one. */
  takenAt: Date | null;
  /** True when the browser could not decode the image and we send the original. */
  original: boolean;
};

/**
 * Minimal EXIF reader for orientation and DateTimeOriginal.
 *
 * A dependency-free parse of just the two tags we need, rather than pulling in
 * a full EXIF library for ~40 lines of work.
 */
function readExif(buffer: ArrayBuffer): { orientation: number; takenAt: Date | null } {
  const fallback = { orientation: 1, takenAt: null };
  const view = new DataView(buffer);

  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return fallback; // not a JPEG

  let offset = 2;
  while (offset + 4 < view.byteLength) {
    const marker = view.getUint16(offset);
    const size = view.getUint16(offset + 2);

    // APP1 is where EXIF lives.
    if (marker === 0xffe1) {
      const exifStart = offset + 4;
      if (view.getUint32(exifStart) !== 0x45786966) return fallback; // "Exif"

      const tiff = exifStart + 6;
      if (tiff + 8 > view.byteLength) return fallback;

      const little = view.getUint16(tiff) === 0x4949;
      const ifdOffset = view.getUint32(tiff + 4, little);
      let dir = tiff + ifdOffset;
      if (dir + 2 > view.byteLength) return fallback;

      let orientation = 1;
      let takenAt: Date | null = null;
      let exifIfd = 0;

      const readDir = (dirStart: number) => {
        if (dirStart + 2 > view.byteLength) return;
        const count = view.getUint16(dirStart, little);

        for (let i = 0; i < count; i++) {
          const entry = dirStart + 2 + i * 12;
          if (entry + 12 > view.byteLength) return;

          const tag = view.getUint16(entry, little);

          if (tag === 0x0112) {
            orientation = view.getUint16(entry + 8, little);
          } else if (tag === 0x8769) {
            exifIfd = tiff + view.getUint32(entry + 8, little);
          } else if (tag === 0x9003 || tag === 0x0132) {
            // DateTimeOriginal / DateTime, format "YYYY:MM:DD HH:MM:SS".
            const strOffset = tiff + view.getUint32(entry + 8, little);
            if (strOffset + 19 <= view.byteLength) {
              let text = '';
              for (let c = 0; c < 19; c++) text += String.fromCharCode(view.getUint8(strOffset + c));
              const match = text.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
              if (match) {
                const [, y, mo, d, h, mi, s] = match;
                // EXIF timestamps have no zone; treat as local time.
                const parsed = new Date(+y, +mo - 1, +d, +h, +mi, +s);
                if (!Number.isNaN(parsed.getTime())) takenAt = takenAt ?? parsed;
              }
            }
          }
        }
      };

      readDir(dir);
      if (exifIfd) readDir(exifIfd);

      return { orientation, takenAt };
    }

    if ((marker & 0xff00) !== 0xff00) break;
    offset += 2 + size;
  }

  return fallback;
}

/**
 * Canvas transform that bakes EXIF orientation into the pixels.
 *
 * Canvas drawing discards EXIF, so without this every portrait photo from a
 * phone comes out rotated 90 degrees -- the most common bug in this kind of
 * upload flow, and one that only shows up on real devices.
 */
function applyOrientation(
  ctx: CanvasRenderingContext2D,
  orientation: number,
  w: number,
  h: number,
) {
  switch (orientation) {
    case 2: ctx.transform(-1, 0, 0, 1, w, 0); break;
    case 3: ctx.transform(-1, 0, 0, -1, w, h); break;
    case 4: ctx.transform(1, 0, 0, -1, 0, h); break;
    case 5: ctx.transform(0, 1, 1, 0, 0, 0); break;
    case 6: ctx.transform(0, 1, -1, 0, h, 0); break;
    case 7: ctx.transform(0, -1, -1, 0, h, w); break;
    case 8: ctx.transform(0, -1, 1, 0, 0, w); break;
    default: break;
  }
}

/** Orientations 5-8 swap the image's width and height. */
const SWAPS_AXES = new Set([5, 6, 7, 8]);

async function decode(file: Blob): Promise<HTMLImageElement | ImageBitmap | null> {
  // createImageBitmap handles HEIC on Safari and is faster everywhere else.
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to the <img> path.
    }
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Downscale and re-encode a photo for upload.
 *
 * If the browser cannot decode the file -- most often an iPhone .heic opened in
 * desktop Chrome or Firefox -- we upload the original bytes untouched rather
 * than silently producing a blank image. That fallback is affordable only
 * because uploads go straight to storage instead of through a serverless
 * function with a 4.5MB body cap.
 */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  let takenAt: Date | null = null;
  let orientation = 1;

  try {
    const head = await file.slice(0, 128 * 1024).arrayBuffer();
    const exif = readExif(head);
    orientation = exif.orientation;
    takenAt = exif.takenAt;
  } catch {
    // No EXIF is normal (screenshots, downloads). Carry on.
  }

  // Fall back to the file's own timestamp, which is right for camera-roll photos.
  if (!takenAt && file.lastModified) {
    const modified = new Date(file.lastModified);
    if (!Number.isNaN(modified.getTime())) takenAt = modified;
  }

  const source = await decode(file);
  if (!source) {
    return {
      blob: file,
      extension: file.name.split('.').pop()?.toLowerCase() || 'jpg',
      takenAt,
      original: true,
    };
  }

  const srcW = 'width' in source ? source.width : 0;
  const srcH = 'height' in source ? source.height : 0;

  if (!srcW || !srcH) {
    return { blob: file, extension: 'jpg', takenAt, original: true };
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(srcW, srcH));
  const drawW = Math.round(srcW * scale);
  const drawH = Math.round(srcH * scale);
  const swap = SWAPS_AXES.has(orientation);

  const canvas = document.createElement('canvas');
  canvas.width = swap ? drawH : drawW;
  canvas.height = swap ? drawW : drawH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return { blob: file, extension: 'jpg', takenAt, original: true };

  applyOrientation(ctx, orientation, drawW, drawH);
  ctx.drawImage(source as CanvasImageSource, 0, 0, drawW, drawH);
  if ('close' in source) source.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
  );

  if (!blob || blob.size === 0) {
    return { blob: file, extension: 'jpg', takenAt, original: true };
  }

  return { blob, extension: 'jpg', takenAt, original: false };
}
