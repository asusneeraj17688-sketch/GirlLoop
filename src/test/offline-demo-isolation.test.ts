import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const demoSource = readFileSync(resolve(process.cwd(), "src/routes/demo.tsx"), "utf8");
const rootSource = readFileSync(resolve(process.cwd(), "src/routes/__root.tsx"), "utf8");
const stagingPreviewSource = readFileSync(
  resolve(process.cwd(), "src/routes/staging-preview.tsx"),
  "utf8",
);

describe("public Random Loop offline UI demo", () => {
  it("contains the complete synthetic journey and required visual sections", () => {
    for (const label of [
      "Start Chatting",
      "18+ declaration",
      "Guest #RL-DEMO-2048",
      "Random Text Chat",
      "Random Video Chat",
      "Skip / Next",
      "Friend Request demonstration",
      "Premium",
      "Create your account",
      "AaravCreates",
      "MayaSketch",
    ])
      expect(demoSource).toContain(label);
    expect(demoSource).toContain("Fictional sample identity");
    expect(demoSource).toContain("No payment");
    expect(demoSource).toContain("no account was created");
  });

  it("has no member API, auth, database, realtime, payment or media integration", () => {
    const forbidden = [
      "fetch(",
      "XMLHttpRequest",
      "WebSocket",
      "EventSource",
      "useAuth",
      "apiRequest",
      "useQuery",
      "useMutation",
      "supabase",
      "/api/",
      "RTCPeerConnection",
      "getUserMedia",
      "mediaDevices",
      "PaymentRequest",
      "localStorage",
      "sessionStorage",
      "document.cookie",
    ];
    for (const fragment of forbidden) expect(demoSource).not.toContain(fragment);
    expect(demoSource).toContain("setMessages");
    expect(demoSource).toContain("setFriendRequestSent");
    expect(demoSource).toContain("setPremiumOpen");
  });

  it("bypasses live auth and calling providers only for the isolated demo route", () => {
    expect(rootSource).toContain('state.location.pathname === "/demo"');
    expect(rootSource).toContain('state.location.pathname === "/staging-preview"');
    expect(rootSource).toContain("{syntheticPreviewOnly ? (");
    expect(rootSource).toContain("<AuthProvider>");
    expect(rootSource).toContain("<CallProvider>");
    expect(rootSource).toContain("<CallOverlay />");
  });

  it("provides responsive, overflow-safe layouts", () => {
    expect(demoSource).toContain("min-w-0");
    expect(demoSource).toContain("overflow-x-hidden");
    expect(demoSource).toContain("sm:grid-cols-");
    expect(demoSource).toContain("lg:");
    expect(demoSource).toContain("xl:grid-cols-");
  });

  it("explains restricted Staging denial and links to the disconnected demo without retry loops", () => {
    expect(stagingPreviewSource).toContain(
      "Restricted Staging preview unavailable for this account",
    );
    expect(stagingPreviewSource).toContain("applicable age-eligibility checks");
    expect(stagingPreviewSource).toContain('to="/demo"');
    expect(stagingPreviewSource).toContain(
      'accessResponse.status === 401 ? "signed_out" : "restricted"',
    );
    expect(stagingPreviewSource).toContain('search={{ next: "staging-preview" }}');
  });
});
