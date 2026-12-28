import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publicDocument } from './public-document';

test('retains block anchors and resolves links to blocks in the current post', () => {
  const document = publicDocument({ content: [
    { type: 'paragraph', attrs: { blockId: 'p1' }, content: [{ type: 'text', text: 'Go', marks: [{ type: 'internalLink', attrs: { targetBlockId: 'h1' } }] }] },
    { type: 'heading', attrs: { blockId: 'h1', level: 2 }, content: [{ type: 'text', text: 'Heading' }] },
    { type: 'bulletList', attrs: { blockId: 'list1' }, content: [] },
  ] }, 2, 'post1') as any[];
  assert.equal(document[0].blockId, 'p1');
  assert.equal(document[0].children[0].id, 'post1');
  assert.equal(document[0].children[0].targetBlockId, 'h1');
  assert.equal(document[1].blockId, 'h1');
  assert.equal(document[2].blockId, 'list1');
});

test('legacy block IDs match the dashboard conversion for headings and lists', () => {
  const document = publicDocument([
    { type: 'heading', level: 2, children: [{ text: 'Heading' }] },
    { type: 'unordered-list', children: [{ type: 'list-item', children: [] }] },
  ], 1) as any[];
  assert.equal(document[0].blockId, 'legacy-block-0');
  assert.equal(document[1].blockId, 'legacy-block-1-list');
});
