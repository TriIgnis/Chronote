export interface ToggleRequest {
 remoteAddress?: string;
 method?: string;
 url?: string;
 host?: string;
 port: number;
 headers: Record<string, string | string[] | undefined>;
}

export const MAX_TOGGLE_BODY_BYTES = 1024;

/** Restrict the local toggle interface to direct companion requests. */
export function validateToggleRequest(request: ToggleRequest): number {
 if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.remoteAddress ?? "")) return 403;
 if (![ `127.0.0.1:${request.port}`, `localhost:${request.port}` ].includes((request.host ?? "").toLowerCase())) return 403;
 if (request.headers.origin !== undefined || Object.keys(request.headers).some(key => key.toLowerCase().startsWith("sec-fetch-"))) return 403;
 if (request.url === "/capture-state" && request.method !== "GET") return 405;
 if (request.url === "/anchor-update" && request.method !== "POST") return 405;
 if (request.url !== "/toggle" && request.url !== "/anchor-update" && request.url !== "/capture-state") return 404;
 if (request.method === "GET") {
  if (request.headers["transfer-encoding"] !== undefined || (request.headers["content-length"] !== undefined && request.headers["content-length"] !== "0")) return 400;
  return 200;
 }
 if (request.method !== "POST") return 405;
 if (request.headers["transfer-encoding"] !== undefined) return 400;
 const contentType = request.headers["content-type"];
 if (typeof contentType !== "string" || !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(contentType)) return 415;
 const contentLength = request.headers["content-length"];
 if (typeof contentLength !== "string" || !/^\d+$/.test(contentLength) || Number(contentLength) === 0) return 400;
 if (Number(contentLength) > MAX_TOGGLE_BODY_BYTES) return 413;
 return 200;
}
