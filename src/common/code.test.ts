import { describe, expect, test } from 'vitest';
import { type AllItemsContext, type CodeParameters, type EachItemContext, type Item, code } from './code.ts';

type Globals = Record<string, unknown>;

/** Runs the jsCode the way an n8n Code node does: as a function body, with the context as globals and require. */
function runInN8n(parameters: CodeParameters, globals: Globals, modules: Record<string, unknown> = {}): unknown {
  const names = Object.keys(globals);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the test plays n8n, which runs jsCode from its text.
  const body = new Function(...names, 'require', parameters.jsCode) as (...args: unknown[]) => unknown;
  return body(...names.map((name) => globals[name]), (moduleName: string) => modules[moduleName]);
}

/** A function from its exact source text, as Node gives it once the types are stripped. */
function fromSource<F>(source: string): F {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the test needs a source text no transformer touched.
  return (new Function(`return ${source}`) as () => F)();
}

function allItemsGlobals(items: Item[]): Globals {
  return { $input: { all: () => items }, $: undefined, $now: undefined, $today: undefined, DateTime: undefined };
}

function eachItemGlobals(item: Item): Globals {
  return { ...allItemsGlobals([item]), $input: { item }, $json: item.json };
}

function tagAll({ $input }: AllItemsContext): Item[] {
  return $input.all().map((item) => ({ json: { ...item.json, tagged: true } }));
}

function tagOne({ $json }: EachItemContext): Item {
  return { json: { ...$json, tagged: true } };
}

describe('code', () => {
  test('should run the node once for all items when no mode is given', () => {
    const parameters = code(tagAll);

    expect(parameters.mode).toBe('runOnceForAllItems');
  });

  test('should return the output items of the function when n8n runs the jsCode for all items', () => {
    const parameters = code(tagAll);

    const result = runInN8n(parameters, allItemsGlobals([{ json: { id: 1 } }, { json: { id: 2 } }]));

    expect(result).toEqual([{ json: { id: 1, tagged: true } }, { json: { id: 2, tagged: true } }]);
  });

  test('should run the node once for each item when the mode is each', () => {
    const parameters = code(tagOne, { mode: 'each' });

    expect(parameters.mode).toBe('runOnceForEachItem');
  });

  test('should return the output item of the function when n8n runs the jsCode for one item', () => {
    const parameters = code(tagOne, { mode: 'each' });

    const result = runInN8n(parameters, eachItemGlobals({ json: { id: 1 } }));

    expect(result).toEqual({ json: { id: 1, tagged: true } });
  });

  test('should keep the function named in the jsCode when it converts it', () => {
    const parameters = code(tagAll);

    expect(parameters.jsCode).toMatch(/^function tagAll\(/);
  });

  test('should require each module and pass it in the context when modules names it', () => {
    function withClock({ $input, clock }: AllItemsContext & { clock: { now(): number } }): Item[] {
      return $input.all().map((item) => ({ json: { ...item.json, at: clock.now() } }));
    }
    const parameters = code(withClock, { modules: { clock: 'node:clock' } });

    const result = runInN8n(parameters, allItemsGlobals([{ json: {} }]), { 'node:clock': { now: () => 42 } });

    expect(result).toEqual([{ json: { at: 42 } }]);
  });

  test('should write the require line of a module when modules names it', () => {
    function withCrypto({ $input }: AllItemsContext & { crypto: unknown }): Item[] {
      return $input.all();
    }

    const parameters = code(withCrypto, { modules: { crypto: 'crypto' } });

    expect(parameters.jsCode).toContain("const crypto = require('crypto');");
  });

  test('should remove the gaps of stripped types when it converts the function', () => {
    const fn = fromSource<(context: AllItemsContext) => Item[]>(
      ['function gaps({ $input }     )         {', '  const items = $input.all()          ;', '  return items;', '}'].join('\n'),
    );

    const parameters = code(fn);

    expect(parameters.jsCode).toContain(
      ['function gaps({ $input }) {', '  const items = $input.all();', '  return items;', '}'].join('\n'),
    );
  });

  test('should keep the spaces inside strings, regular expressions and comments when it removes gaps', () => {
    const fn = fromSource<(context: AllItemsContext) => Item[]>(
      ["function spaces(_context)   {", "  return [{ json: { a: 'x   y', b: `x   ${1}   y`, c: /x   y/.source } }]; // x   y", '}'].join('\n'),
    );

    const parameters = code(fn);

    expect(parameters.jsCode).toContain(
      "  return [{ json: { a: 'x   y', b: `x   ${1}   y`, c: /x   y/.source } }]; // x   y",
    );
  });

  test.each([
    ['an arrow function', (): Item[] => []],
    ['an anonymous function', fromSource<() => Item[]>('function () { return []; }')],
    ['a class', class Tagger {}],
    ['a native function', Array.prototype.map],
  ])('should throw when the function is %s', (_kind, fn) => {
    const convert = (): CodeParameters => code(fn as (context: AllItemsContext) => Item[]);

    expect(convert).toThrow(/only a named function declaration/);
  });

  test('should throw when a module key is a name of the context', () => {
    function withInput({ $input }: AllItemsContext): Item[] {
      return $input.all();
    }

    const convert = (): CodeParameters => code(withInput, { modules: { $input: 'crypto' } });

    expect(convert).toThrow(/module key "\$input"/);
  });
});
