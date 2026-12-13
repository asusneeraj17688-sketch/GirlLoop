import crypto from "node:crypto";
import type {
  CallingEnvStatus,
  CallingSettings,
  IceConfigResponse,
  IceServerEntry,
} from "../lib/types";

const DEFAULT_STUN_URLS = ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"];

type ParsedIceUrlList = {
  urls: string[];
  invalidCount: number;
};

function isValidIceUrl(value: string): boolean {
  const schemeMatch = value.match(/^(stun|stuns|turn|turns):(.+)$/i);
  if (!schemeMatch?.[2]) return false;

  const [authority, ...queryParts] = schemeMatch[2].split("?");
  if (!authority || authority.includes("/") || /\s/.test(authority)) return false;

  const authorityMatch = authority.match(
    /^(?:[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?|\[[0-9a-f:]+\])(?::([0-9]{1,5}))?$/i,
  );
  if (!authorityMatch) return false;

  const port = authorityMatch[1] ? Number(authorityMatch[1]) : null;
  if (port !== null && (!Number.isInteger(port) || port < 1 || port > 65535)) {
    return false;
  }

  if (queryParts.length > 1) return false;
  if (queryParts.length === 1 && !/^transport=(udp|tcp)$/i.test(queryParts[0] ?? "")) {
    return false;
  }

  return true;
}

function parseIceUrlList(raw: string | undefined): ParsedIceUrlList {
  if (!raw?.trim()) return { urls: [], invalidCount: 0 };

  const urls: string[] = [];
  let invalidCount = 0;

  for (const item of raw.split(",")) {
    const value = item.trim();
    if (!value) continue;
    if (isValidIceUrl(value)) urls.push(value);
    else invalidCount += 1;
  }

  return { urls, invalidCount };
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
  const settingsStun = parseIceUrlList(settings.stunUrls.join(","));
  const envStun = parseIceUrlList(process.env["ICE_STUN_URLS"]);
  const stunUrls =
    settingsStun.urls.length > 0
      ? settingsStun.urls
      : envStun.urls.length > 0
        ? envStun.urls
        : DEFAULT_STUN_URLS;

  const iceServers: IceServerEntry[] = stunUrls.map((url) => ({ urls: url }));

  const turnRaw =
    settings.turnUrls.length > 0 ? settings.turnUrls.join(",") : process.env["TURN_SERVER_URLS"];
  const turnUrls = parseIceUrlList(turnRaw).urls;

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
  const turnRaw = settings?.turnUrls.length
    ? settings.turnUrls.join(",")
    : process.env["TURN_SERVER_URLS"];
  const parsedTurn = parseIceUrlList(turnRaw);
  const staticTurnSecret = Boolean(process.env["TURN_STATIC_SECRET"]?.trim());
  const staticTurnPair = Boolean(
    process.env["TURN_USERNAME"]?.trim() && process.env["TURN_CREDENTIAL"]?.trim(),
  );
  const hasCreds = staticTurnSecret || staticTurnPair;
  const turnDisabledByProviderMode = settings?.providerMode === "webrtc-stun-only";
  const turnMissingEnvironmentVariables: string[] = [];

  if (parsedTurn.urls.length === 0 || parsedTurn.invalidCount > 0) {
    turnMissingEnvironmentVariables.push("TURN_SERVER_URLS");
  }
  if (!hasCreds) {
    turnMissingEnvironmentVariables.push(
      "TURN_STATIC_SECRET or both TURN_USERNAME and TURN_CREDENTIAL",
    );
  }

  return {
    supabaseConfigured,
    turnEnvConfigured: turnMissingEnvironmentVariables.length === 0 && !turnDisabledByProviderMode,
    turnProviderName: process.env["TURN_PROVIDER_NAME"]?.trim() || "unconfigured",
    turnMissingEnvironmentVariables,
    turnInvalidUrlCount: parsedTurn.invalidCount,
    turnDisabledByProviderMode,
    adminPasscodeConfigured: Boolean(process.env["ADMIN_PASSCODE"]?.trim()),
    paymentGatewayMode: "disabled",
    paymentWebhookConfigured: false,
    adProviderConfigured: Boolean(process.env["AD_PROVIDER_CLIENT_ID"]?.trim()),
  };
}
