import { describe, expect, test } from 'vitest';
import type { AllItemsContext, Item } from '#common/workflow';
import { sayHello } from './hello.code.ts';

function allItems(items: Item[]): AllItemsContext {
  return { $input: { all: () => items } } as AllItemsContext;
}

describe('sayHello', () => {
  test('should add the greeting to each item when it runs', () => {
    const context = allItems([{ json: { name: 'Ada' } }]);

    const result = sayHello(context);

    expect(result).toEqual([{ json: { name: 'Ada', message: 'Hello from Boilerlift' } }]);
  });
});
