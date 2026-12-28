import assert from "node:assert/strict";
import test from "node:test";
import { convertLegacyDocument } from "./content-model";

function legacyCode(lines: { text: string }[][]) {
  return {
    type: "component-block",
    component: "codeBlock",
    children: [
      { type: "component-inline-prop", children: [{ text: "caption" }] },
      { type: "component-block-prop", children: lines.map((children) => ({ type: "paragraph", children })) },
    ],
  };
}

test("legacy code paragraphs retain line breaks, blank lines, and text fragments", () => {
  const doc = convertLegacyDocument([legacyCode([
    [{ text: "  first" }, { text: " line" }],
    [{ text: "" }],
    [{ text: "third\ninside" }],
    [{ text: "" }],
  ])]);
  assert.equal(doc.content[0].type, "codeBlock");
  assert.equal(doc.content[0].content?.[0].text, "  first line\n\nthird\ninside\n");
});

test("an empty legacy code block has no empty text node", () => {
  const doc = convertLegacyDocument([legacyCode([[{ text: "" }]])]);
  assert.deepEqual(doc.content[0].content, []);
});
