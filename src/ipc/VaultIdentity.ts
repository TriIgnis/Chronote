import { createHash } from "node:crypto";

/** A stable local identity; this is not a secret or authentication token. */
export function vaultIdentity(basePath: string, platform: string): string {
 let canonical = basePath.replace(/\\/g, "/").replace(/\/+$/, "");
 if (platform === "win32") canonical = canonical.toLowerCase();
 return createHash("sha256").update(canonical).digest("hex");
}
