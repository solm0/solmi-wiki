import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("ChatGPT generation and chat fail before database or inference without the credit confirmation", () => {
  for (const action of ["generate", "send"]) {
    const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/learning-agent.ts"], {
      input: JSON.stringify({ action, model: "chatgpt:test", postId: "unused", text: "test" }), encoding: "utf8", timeout: 15000,
    });
    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout);
    assert.equal(response.ok, false);
    assert.match(response.error, /credit use for apps is disabled/);
  }
});
