import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

const root = join(import.meta.dirname, '..', 'app', 'admin');
const pages = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((file) =>
  file.endsWith('page.tsx'),
);

describe('admin pages', () => {
  it('finds the pages', () => assert.ok(pages.length >= 6));

  for (const page of pages) {
    it(`checks the operator before anything else in ${page}`, () => {
      const source = readFileSync(join(root, page), 'utf8');
      const body = source.slice(source.indexOf('export default async function'));
      assert.match(body, /^[\s\S]*?\) \{\n {2}await requireOperator\(/);
      assert.ok(body.indexOf('await requireOperator(') === body.indexOf('await '));
    });
  }
});
