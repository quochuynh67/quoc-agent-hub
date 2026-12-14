import test from 'node:test';
import assert from 'node:assert/strict';
import { acknowledgementText, bugFallbackText, explicitCcPeople,
  shouldAcknowledgeBug } from './bug_followup.mjs';

test('Chinese routing report gets a specific immediate acknowledgement and Meegle follow-up', () => {
  const message = { text: 'Điều tra bug này thử\n[Image][Image]\ncid=4364\n同时有4个坐席在线，一共进线9个对话，但是图1的坐席一个对话都没有分配到，请协助检查这个情况' };
  assert.equal(shouldAcknowledgeBug(message), true);
  assert.match(acknowledgementText(message), /4个坐席在线.*9个对话/);
  assert.match(acknowledgementText(message), /正在核对日志/);
  assert.match(bugFallbackText(message, { imageCount: 5 }), /5 张截图/);
  assert.match(bugFallbackText(message), /Meegle.*Bugs.*cid/);
});

test('CC selects only explicitly named participants when present', () => {
  const message = { text: 'Bug report\n@Vincent @Hana cc:@Danny @Martin',
    authorId: 'ou_author', selfId: 'ou_self', mentionedUsers: [
      { id: 'ou_vincent', name: 'Vincent' }, { id: 'ou_hana', name: 'Hana' },
      { id: 'ou_danny', name: 'Danny' }, { id: 'ou_martin', name: 'Martin' },
    ] };
  assert.deepEqual(explicitCcPeople(message).map(person => person.name),
    ['Danny', 'Martin']);
});
