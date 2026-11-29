import { describe, expect, it } from "vitest";
import { vaultIdentity } from "../src/ipc/VaultIdentity";
describe("vault identity", () => {
 it("treats Windows path case and separators consistently", () => {
  expect(vaultIdentity("C:\\Notes\\Vault\\", "win32")).toBe(vaultIdentity("c:/notes/vault", "win32"));
 });
 it("distinguishes different vault paths", () => {
  expect(vaultIdentity("/notes/one", "linux")).not.toBe(vaultIdentity("/notes/two", "linux"));
 });
});
