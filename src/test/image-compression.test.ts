import { describe, expect, it } from "vitest";
import { compressProfileImage } from "@/lib/image-compression";

describe("profile image compression input validation", () => {
  it("rejects unsupported image formats before attempting to decode them", async () => {
    const file = new File(["<svg></svg>"], "profile.svg", { type: "image/svg+xml" });

    await expect(compressProfileImage(file)).rejects.toThrow(
      "Choose a JPG, PNG, or WebP image.",
    );
  });

  it("rejects empty and oversized uploads before decoding", async () => {
    const empty = new File([], "empty.png", { type: "image/png" });
    const oversized = new File([new Uint8Array(8 * 1024 * 1024 + 1)], "large.png", {
      type: "image/png",
    });

    await expect(compressProfileImage(empty)).rejects.toThrow(
      "Choose an image smaller than 8 MB.",
    );
    await expect(compressProfileImage(oversized)).rejects.toThrow(
      "Choose an image smaller than 8 MB.",
    );
  });
});
