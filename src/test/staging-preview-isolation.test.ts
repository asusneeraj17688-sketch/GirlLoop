import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const previewSource = readFileSync(
  resolve(process.cwd(), "src/routes/staging-preview.tsx"),
  "utf8",
);
const rootSource = readFileSync(resolve(process.cwd(), "src/routes/__root.tsx"), "utf8");

describe("synthetic Staging preview isolation", () => {
  it("requires the server-issued authenticated Staging preview scope before rendering", () => {
    expect(previewSource).toContain("/api/staging/preview-mode");
    expect(previewSource).toContain('credentials: "omit"');
    expect(previewSource).toContain("/api/staging/preview-access");
    expect(previewSource).toContain('credentials: "include"');
    expect(previewSource).toContain('"own_profile"');
    expect(previewSource).toContain('"home_preview"');
    expect(previewSource).toContain("Staging tester sign-in required");
    expect(previewSource).toContain('search={{ next: "staging-preview" }}');
    expect(previewSource).toContain("Your Staging account");
    expect(previewSource).not.toContain("useAuth");
    expect(previewSource).not.toContain("apiRequest");
    expect(previewSource).not.toContain("/api/auth/me");
    expect(previewSource).not.toContain("/api/realtime/stream");
    expect(previewSource).not.toContain("getUserMedia");
    expect(previewSource).not.toContain("RTCPeerConnection");
    expect(previewSource).not.toContain("random-chat/join");
    expect(previewSource).not.toContain("random-video/join");
    expect(previewSource).toContain("Synthetic Staging preview only");
    expect(previewSource).toContain("DEMO-2048");
  });

  it("does not mount AuthProvider, CallProvider or CallOverlay on the preview route", () => {
    expect(rootSource).toContain('["/staging-preview", "/demo"].includes(state.location.pathname)');
    expect(rootSource).toContain("{syntheticPreviewOnly ? (");
    expect(rootSource).toContain("<AuthProvider>");
    expect(rootSource).toContain("<CallProvider>");
    expect(rootSource).toContain("<CallOverlay />");
    expect(rootSource).toContain("<Outlet />");
  });
});
