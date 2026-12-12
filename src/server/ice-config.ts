import crypto from "node:crypto";
import type {
  CallingEnvStatus,
  CallingSettings,
  IceConfigResponse,
  IceServerEntry,
} from "../lib/types";

const DEFAULT_STUN_URLS = ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"];

function parseCommaUrls(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => /^(stun|stuns|turn|turns):/i.test(item));
}

function buildEphemeralTurnCredentials(userId: string, secret: string) {
  // Coturn REST API ephemeral HMAC-SHA1 credential (valid for 12 hours)
  const ttlSeconds = 12 * 60 * 60;
  const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
  const username = `${expiry}:${userId}`;
  const credential = crypto.createHmac("sha1", secret).update(username).digest("base64");
  return { username, credential };
}

export function buildIceConfigForUser(
  userId: string,
  settings: CallingSettings,
): IceConfigResponse {
  const envStun = parseCommaUrls(process.env["ICE_STUN_URLS"]);
  const stunUrls =
    settings.stunUrls.length > 0
      ? settings.stunUrls
      : envStun.length > 0
        ? envStun
        : DEFAULT_STUN_URLS;

  const iceServers: IceServerEntry[] = stunUrls.map((url) => ({ urls: url }));

  const envTurnUrls = parseCommaUrls(process.env["TURN_SERVER_URLS"]);
  const turnUrls = settings.turnUrls.length > 0 ? settings.turnUrls : envTurnUrls;

  const staticTurnSecret = process.env["TURN_STATIC_SECRET"]?.trim();
  const staticTurnUser = process.env["TURN_USERNAME"]?.trim();
  const staticTurnCred = process.env["TURN_CREDENTIAL"]?.trim();

  let hasTurnConfigured = false;

  if (
    settings.providerMode !== "webrtc-stun-only" &&
    turnUrls.length > 0 &&
    (staticTurnSecret || (staticTurnUser && staticTurnCred))
  ) {
    hasTurnConfigured = true;
    if (staticTurnSecret) {
      const creds = buildEphemeralTurnCredentials(userId, staticTurnSecret);
      iceServers.push({
        urls: turnUrls,
        username: creds.username,
        credential: creds.credential,
      });
    } else if (staticTurnUser && staticTurnCred) {
      iceServers.push({
        urls: turnUrls,
        username: staticTurnUser,
        credential: staticTurnCred,
      });
    }
  }

  return {
    iceServers,
    hasTurnConfigured,
    providerMode: settings.providerMode,
  };
}

export function getSafeCallingEnvStatus(settings?: CallingSettings): CallingEnvStatus {
  const supabaseConfigured = Boolean(
    process.env["VITE_SUPABASE_URL"]?.trim() && process.env["VITE_SUPABASE_ANON_KEY"]?.trim(),
  );
  const envTurnUrls = parseCommaUrls(process.env["TURN_SERVER_URLS"]);
  const turnUrls = settings?.turnUrls.length ? settings.turnUrls : envTurnUrls;
  const staticTurnSecret = Boolean(process.env["TURN_STATIC_SECRET"]?.trim());
  const staticTurnPair = Boolean(
    process.env["TURN_USERNAME"]?.trim() && process.env["TURN_CREDENTIAL"]?.trim(),
  );
  const hasCreds = staticTurnSecret || staticTurnPair;
  const turnDisabledByProviderMode = settings?.providerMode === "webrtc-stun-only";
  const turnMissingEnvironmentVariables: string[] = [];
  if (turnUrls.length === 0) turnMissingEnvironmentVariables.push("TURN_SERVER_URLS");
  if (!hasCreds) {
    turnMissingEnvironmentVariables.push(
      "TURN_STATIC_SECRET or both TURN_USERNAME and TURN_CREDENTIAL",
    );
  }
  const paymentGatewayMode = "disabled" as const;

  return {
    supabaseConfigured,
    turnEnvConfigured: turnMissingEnvironmentVariables.length === 0 && !turnDisabledByProviderMode,
    turnProviderName: process.env["TURN_PROVIDER_NAME"]?.trim() || "unconfigured",
    turnMissingEnvironmentVariables,
    turnDisabledByProviderMode,
    adminPasscodeConfigured: Boolean(process.env["ADMIN_PASSCODE"]?.trim()),
    paymentGatewayMode,
    paymentWebhookConfigured: false,
    adProviderConfigured: Boolean(process.env["AD_PROVIDER_CLIENT_ID"]?.trim()),
  };
}
