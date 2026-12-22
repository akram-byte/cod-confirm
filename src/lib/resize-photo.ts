/*
 * Makes a phone photo (4 MB, 4000 px) light enough for a customer on 3G, in the seller's browser:
 * about 100 KB for the order page and a few KB for lists.
 */

function draw(img: ImageBitmap, max: number) {
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d")!;
  // A cut-out product keeps a white background.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const encode = (c: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob | null>((done) => c.toBlob(done, type, quality));

/** Throws when the browser can't read the file (HEIC on a computer, a damaged file). */
export async function resizePhoto(file: File): Promise<{ photo: Blob; thumb: Blob }> {
  const img = await createImageBitmap(file);
  const big = draw(img, 1080);
  const small = draw(img, 160);
  img.close();
  // Older Safari can't write WebP and gives a PNG instead: use JPEG there.
  const probe = await encode(small, "image/webp", 0.8);
  const type = probe?.type === "image/webp" ? "image/webp" : "image/jpeg";
  let photo: Blob | null = null;
  for (const q of [0.82, 0.65, 0.45]) {
    photo = await encode(big, type, q);
    if (photo && photo.size <= 400_000) break;
  }
  const thumb = await encode(small, type, 0.8);
  if (!photo || !thumb) throw new Error("can't write the photo");
  return { photo, thumb };
}
