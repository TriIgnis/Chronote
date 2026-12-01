import { IncomingMessage, ServerResponse, STATUS_CODES } from "node:http";
import { CaptureTrigger, ScreenBounds } from "../core/types";
import { MAX_TOGGLE_BODY_BYTES, validateToggleRequest } from "./RequestPolicy";

function isBounds(bounds: ScreenBounds | null | undefined, maxSize: number) {
 return !!bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isSafeInteger) &&
  Math.abs(bounds.x) <= 100_000 && Math.abs(bounds.y) <= 100_000 &&
  bounds.width >= 1 && bounds.width <= maxSize && bounds.height >= 1 && bounds.height <= maxSize;
}

function isCaptureTrigger(value: unknown): value is CaptureTrigger {
 if (!value || typeof value !== "object") return false;
 const trigger = value as Partial<CaptureTrigger>;
 return trigger.version === 1 && (trigger.source === "ball" || trigger.source === "tray") &&
  (trigger.action === undefined || trigger.action === "anchor") &&
  (isBounds(trigger.anchor, 1024) || (trigger.source === "tray" && trigger.anchor === null && trigger.action === undefined)) &&
  (trigger.workArea === undefined || isBounds(trigger.workArea, 32_768));
}

function sendResult(res: ServerResponse, status: number, message: string) {
 res.writeHead(status, { "Content-Type": "application/json", Connection: "close" });
 res.end(JSON.stringify(status === 200 ? { ok: true } : { error: message }));
}

export function createToggleHandler(getPort: () => number, getVaultId: () => string | null, toggle: (trigger?: CaptureTrigger) => void) {
 return (req: IncomingMessage, res: ServerResponse): void => {
  const status = validateToggleRequest({ remoteAddress: req.socket.remoteAddress, method: req.method, url: req.url,
   host: req.headers.host, port: getPort(), headers: req.headers });
  if (status !== 200) {
   sendResult(res, status, STATUS_CODES[status] ?? "Invalid request");
   return;
  }
  const expectedVault = req.headers["x-chronote-vault"];
  if (expectedVault !== undefined && (typeof expectedVault !== "string" || expectedVault !== getVaultId())) {
   sendResult(res, 409, "Vault mismatch");
   return;
  }
  if (req.method === "GET") {
   toggle();
   sendResult(res, 200, "");
   return;
  }

  const chunks: Buffer[] = [];
  req.setTimeout(2000, () => req.destroy());
  let receivedBytes = 0;
  let rejected = false;
  req.on("data", chunk => {
   if (rejected) return;
   receivedBytes += chunk.length;
   if (receivedBytes > MAX_TOGGLE_BODY_BYTES) {
    rejected = true;
    sendResult(res, 413, "Request body too large");
    req.destroy();
    return;
   }
   chunks.push(chunk);
  });
  req.on("end", () => {
   if (rejected) return;
   let trigger: unknown;
   try {
    trigger = JSON.parse(Buffer.concat(chunks).toString("utf8"));
   } catch {
    sendResult(res, 400, "Invalid JSON body");
    return;
   }
   if (!isCaptureTrigger(trigger)) {
    sendResult(res, 400, "Invalid capture trigger");
    return;
   }
   toggle(trigger);
   sendResult(res, 200, "");
  });
 };
}
