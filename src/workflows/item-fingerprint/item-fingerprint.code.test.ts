import * as crypto from 'node:crypto';
import { describe, expect, test } from 'vitest';
import type { EachItemContext, Json } from '#common/code';
import { addFingerprint } from './item-fingerprint.code.ts';

function eachItem(json: Json): EachItemContext & { crypto: typeof crypto } {
  return { $input: { item: { json } }, $json: json, crypto } as EachItemContext & { crypto: typeof crypto };
}

describe('addFingerprint', () => {
  test('should add the sha256 of the item JSON when it runs', () => {
    const context = eachItem({ email: 'ada@example.com' });

    const result = addFingerprint(context);

    expect(result).toEqual({
      json: {
        email: 'ada@example.com',
        fingerprint: crypto.createHash('sha256').update('{"email":"ada@example.com"}').digest('hex'),
      },
    });
  });

  test('should give the same fingerprint when two items hold the same JSON', () => {
    const first = eachItem({ email: 'ada@example.com' });
    const second = eachItem({ email: 'ada@example.com' });

    const results = [addFingerprint(first), addFingerprint(second)];

    expect(results[0]?.json.fingerprint).toBe(results[1]?.json.fingerprint);
  });
});
