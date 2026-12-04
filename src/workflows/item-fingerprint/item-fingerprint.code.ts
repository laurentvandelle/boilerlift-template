// The functions of the Code nodes of item-fingerprint.workflow.ts, tested by item-fingerprint.code.test.ts.
// Each one runs inside n8n from its source text: it imports no value and uses nothing outside its own body.
// Modules come in the context: code() writes their require() line from the workflow's `modules` option.
import type { EachItemContext, Item } from '#common/code';
import type * as Crypto from 'node:crypto';

type FingerprintContext = EachItemContext & { crypto: typeof Crypto };

export function addFingerprint({ $json, crypto }: FingerprintContext): Item {
  const fingerprint = crypto.createHash('sha256').update(JSON.stringify($json)).digest('hex');
  return { json: { ...$json, fingerprint } };
}
