export function applySecurityHeaders(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  const defaults: Record<string, string> = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
  };

  for (const [name, value] of Object.entries(defaults)) {
    if (!headers.has(name)) headers.set(name, value);
  }

  let isHttps = false;
  try {
    isHttps = new URL(request.url).protocol === "https:";
  } catch {
    isHttps = false;
  }

  if (process.env["NODE_ENV"] === "production" && isHttps) {
    headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
