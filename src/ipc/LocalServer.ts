import { IncomingMessage, ServerResponse, STATUS_CODES } from "node:http";
import { validateToggleRequest } from "./RequestPolicy";

export function createToggleHandler(getPort: () => number, getVaultId: () => string | null, toggle: () => void) {
 return (req: IncomingMessage, res: ServerResponse): void => {
  const status = validateToggleRequest({ remoteAddress: req.socket.remoteAddress, method: req.method, url: req.url,
   host: req.headers.host, port: getPort(), headers: req.headers });
  if (status !== 200) {
   res.writeHead(status, { Connection: "close" });
   res.end(STATUS_CODES[status]);
   return;
  }
  const expectedVault = req.headers["x-chronote-vault"];
  if (expectedVault !== undefined && (typeof expectedVault !== "string" || expectedVault !== getVaultId())) {
   res.writeHead(409, { Connection: "close" });
   res.end("Vault mismatch");
   return;
  }
  toggle();
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true }));
 };
}
