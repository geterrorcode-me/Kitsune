// Regression guard: kitsune-player customType must expose the Hls instance as art.hls.
// artplayer-plugin-hls-control reads art.hls on ready/restart and throws
// 'Cannot find instance of HLS from "art.hls"' when b.hls?.media !== $video.
// Without the assignment the plugin dies and Quality/Audio controls never register
// (video still plays because attachMedia itself works — the bug is silent).
// Offline source guard, same style as tests/mkissa-bootstrap.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(
  new URL("../src/components/kitsune-player.tsx", import.meta.url),
  "utf8",
);

test("customType.m3u8 assigns the Hls instance to art.hls (plugin contract)", () => {
  const m = SRC.match(/\.hls\s*=\s*hls\s*;/);
  assert.ok(
    m,
    "artPlayerInstance.hls = hls assignment missing — HlsControl plugin will throw 'Cannot find instance of HLS'",
  );
});

test("the .hls assignment happens inside customType.m3u8 after attachMedia", () => {
  const attach = SRC.indexOf("attachMedia");
  const assign = SRC.search(/\.hls\s*=\s*hls\s*;/);
  assert.ok(attach >= 0, "attachMedia call not found in kitsune-player.tsx");
  assert.ok(
    assign > attach,
    "assignment must follow attachMedia within the m3u8 handler",
  );
});
