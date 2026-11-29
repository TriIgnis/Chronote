export interface ToggleRequest {
 remoteAddress?: string;
 method?: string;
 url?: string;
 host?: string;
 port: number;
 headers: Record<string, string | string[] | undefined>;
}

/** Restrict the legacy local toggle interface to direct, bodyless requests. */
export function validateToggleRequest(request: ToggleRequest): number {
 if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.remoteAddress ?? "")) return 403;
 if (![ `127.0.0.1:${request.port}`, `localhost:${request.port}` ].includes((request.host ?? "").toLowerCase())) return 403;
 if (request.headers.origin !== undefined || Object.keys(request.headers).some(key => key.toLowerCase().startsWith("sec-fetch-"))) return 403;
 if (request.url !== "/toggle") return 404;
 if (request.method !== "GET") return 405;
 if (request.headers["transfer-encoding"] !== undefined || (request.headers["content-length"] !== undefined && request.headers["content-length"] !== "0")) return 400;
 return 200;
}
