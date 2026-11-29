import { describe, expect, it } from "vitest";
import { resolveConnection } from "../desktop/connection.js";

describe("floating ball vault binding", () => {
 it("binds an unassigned ball to the vault that starts it", () => {
  expect(resolveConnection({ port: 51235, vaultId: "", vaultName: "" }, { port: 51236, vaultId: "/vault/a", vaultName: "A" })).toEqual({ port: 51236, vaultId: "/vault/a", vaultName: "A" });
 });
 it("updates the port when the same vault restarts", () => {
  const original = { port: 51235, vaultId: "/vault/a", vaultName: "A" };
  expect(resolveConnection(original, { port: 51236, vaultId: "/vault/a", vaultName: "A" }).port).toBe(51236);
 });
 it("does not silently switch to another vault", () => {
  const original = { port: 51235, vaultId: "/vault/a", vaultName: "A" };
  expect(resolveConnection(original, { port: 51236, vaultId: "/vault/b", vaultName: "B" })).toBeNull();
 });
 it("ignores a manual relaunch that has no vault identity", () => {
  const original = { port: 51236, vaultId: "/vault/a", vaultName: "A" };
  expect(resolveConnection(original, { port: 51235, vaultId: "", vaultName: "" })).toEqual(original);
 });
});
