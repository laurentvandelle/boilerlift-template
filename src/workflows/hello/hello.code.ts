// The functions of the Code nodes of hello.workflow.ts, tested by hello.code.test.ts.
// Each one runs inside n8n from its source text: it imports no value and uses nothing outside its own body.
import type { AllItemsContext, Item } from '#common/workflow';

export function sayHello({ $input }: AllItemsContext): Item[] {
  return $input.all().map((item) => ({ json: { ...item.json, message: 'Hello from Boilerlift' } }));
}
