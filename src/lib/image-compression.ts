const ACCEPTED_PROFILE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const MAX_STORED_BYTES = 5 * 1024;
const TARGET_BYTES = 5 * 1024;

export async function compressProfileImage(file: File): Promise<Blob> {
  if (!ACCEPTED_PROFILE_IMAGE_TYPES.has(file.type.toLowerCase())) {
    throw new Error("Choose a JPG, PNG, or WebP image.");
  }
  if (file.size === 0 || file.size > MAX_INPUT_BYTES) {
    throw new Error("Choose an image smaller than 8 MB.");
  }
  if (typeof createImageBitmap !== "function") {
    throw new Error("This browser cannot safely resize the selected image.");
  }

  const bitmap = await createImageBitmap(file);
  try {
    const dimensions = [320, 256, 200, 160, 128, 96, 64];
    const qualities = [0.84, 0.76, 0.68, 0.6, 0.52, 0.44, 0.36, 0.28];
    let best: Blob | null = null;

    for (const maxDimension of dimensions) {
      const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the profile image.");

      context.drawImage(bitmap, 0, 0, width, height);

      for (const quality of qualities) {
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (result) => {
              if (result) resolve(result);
              else reject(new Error("Could not compress the profile image."));
            },
            "image/webp",
            quality,
          );
        });

        if (!best || blob.size < best.size) best = blob;
        if (blob.size <= TARGET_BYTES) return blob;
      }
    }

    if (!best || best.size > MAX_STORED_BYTES) {
      throw new Error("This image could not be compressed to 5 KB. Choose a simpler photo.");
    }
    return best;
  } finally {
    bitmap.close();
  }
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not prepare the compressed image."));
    };
    reader.onerror = () => reject(new Error("Could not read the compressed image."));
    reader.readAsDataURL(blob);
  });
}
