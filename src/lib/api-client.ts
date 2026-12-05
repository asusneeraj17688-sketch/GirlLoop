export class ApiRequestError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = "ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Keep any bearer token strictly in JS memory (never localStorage/sessionStorage)
let memoryBearerToken: string | null = null;

export function setMemoryBearerToken(token: string | null) {
  memoryBearerToken = token;
}

export function getMemoryBearerToken(): string | null {
  return memoryBearerToken;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("X-Requested-With", "GirlLoop");
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (memoryBearerToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${memoryBearerToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: "include",
  });

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }

  if (!res.ok) {
    const message =
      typeof parsed["error"] === "string" ? parsed["error"] : `Request failed (${res.status})`;
    const code = typeof parsed["code"] === "string" ? parsed["code"] : "HTTP_ERROR";
    throw new ApiRequestError(res.status, message, code);
  }

  return parsed as T;
}
