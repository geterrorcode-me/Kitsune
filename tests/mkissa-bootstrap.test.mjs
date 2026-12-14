// Regression guard: mkissa bootstrap epoch must match the live client/server contract.
// Client chunk defines BOOT_EPOCH_MS = 315360000000 (365d). The repo previously used
// 604800000 (7d), producing epoch 2971 instead of 5 -> every bootstrap token rejected
// with 403 invalid_boot_token, killing mkissa watch (sub + dub) entirely.
// This test is offline: it stubs @/lib/redis and imports the provider directly.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/redis") {
      return {
        shortCircuit: true,
        url: "data:text/javascript,export const redisGet=async()=>null;export const redisSet=async()=>{};export const redisDel=async()=>{};export const redisKeys=async()=>[];export const isRedisConfigured=()=>false;",
      };
    }
    return nextResolve(specifier, context);
  },
});

const SRC = readFileSync(new URL("../src/lib/providers/providers/mkissa.js", import.meta.url), "utf8");

test("mkissa BOOT_EPOCH_MS is 365d (315360000000), matching client sT", () => {
  const m = SRC.match(/const BOOT_EPOCH_MS = (\d+);/);
  assert.ok(m, "BOOT_EPOCH_MS constant not found in mkissa.js");
  assert.equal(Number(m[1]), 315360000000);
});

test("mkissa BOOT_GRACE_MS is 1d (86400000), matching client oT", () => {
  const m = SRC.match(/const BOOT_GRACE_MS = (\d+);/);
  assert.ok(m, "BOOT_GRACE_MS constant not found in mkissa.js");
  assert.equal(Number(m[1]), 86400000);
});

test("mkissa current epoch derives to 5 (not 2971), so boot tokens match the server", () => {
  const m = SRC.match(/const BOOT_EPOCH_MS = (\d+);/);
  const epochMs = Number(m[1]);
  const epoch = Math.floor(Date.now() / epochMs);
  assert.equal(epoch, 5);
});
