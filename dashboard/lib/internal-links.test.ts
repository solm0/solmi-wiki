import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkableBlocks } from './internal-links';

test('offers a list as one block, not its nested items or paragraphs', () => {
  const document = { type: 'doc', content: [
    { type: 'bulletList', attrs: { blockId: 'list' }, content: [
      { type: 'listItem', attrs: { blockId: 'item' }, content: [
        { type: 'paragraph', attrs: { blockId: 'paragraph' }, content: [{ type: 'text', text: 'Item' }] },
      ] },
    ] },
  ] };
  assert.deepEqual(linkableBlocks(document).map((block) => block.id), ['list']);
});
