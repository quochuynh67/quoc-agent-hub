import test from 'node:test';
import assert from 'node:assert/strict';
import { meegleEvidence, meegleMql, searchTerm } from './work_evidence_cli.mjs';

test('Meegle evidence searches only bounded titles and rejects MQL injection', async () => {
  assert.equal(searchTerm('bug "Email attachment" trong project'), 'Email attachment');
  assert.match(meegleMql('CS Wellytalk', 'attachment'), /LIKE '%attachment%' LIMIT 5$/);
  assert.throws(() => meegleMql('Bad`Project', 'x'), /Invalid/);
  const calls = [];
  const result = await meegleEvidence('bug attachment',
    [{ name: 'CS Wellytalk', key: 'project-key' }], async (_command, args) => {
      calls.push(args);
      return JSON.stringify({ data: { 1: [{ moql_field_list: [
        { key: 'work_item_id', value: { long_value: 42 } },
        { key: 'name', value: { string_value: 'Attachment issue' } },
      ] }] } });
    });
  assert.equal(calls.length, 1);
  assert.deepEqual(result.matches, [{ project: 'CS Wellytalk', type: 'Bugs',
    id: 42, title: 'Attachment issue' }]);
});
