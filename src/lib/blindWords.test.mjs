import test from "node:test";
import assert from "node:assert/strict";
import { blindWords, quoted } from "./blindWords.js";

test("finds gendered words and the rushee's name once each", () => {
  assert.deepEqual(blindWords("Avery said she likes her major. She is a great guy", { names: ["Avery", "Chen"] }), ["Avery", "she", "her"]);
  assert.deepEqual(blindWords("They were great, then left the theme night", { names: ["Avery"] }), []);
  assert.deepEqual(blindWords("You guys should meet them"), []);
  assert.deepEqual(blindWords("She is fun", { pronouns: false }), []);
  assert.deepEqual(blindWords("we will see", { names: ["Will"] }), []);
  assert.deepEqual(blindWords("a (b", { names: ["(b"] }), ["(b"]);
});

test("lists read naturally", () => {
  assert.equal(quoted(["she"]), "“she”");
  assert.equal(quoted(["she", "her"]), "“she” and “her”");
  assert.equal(quoted(["Avery", "she", "her"]), "“Avery”, “she”, “her”");
});
