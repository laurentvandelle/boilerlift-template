import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { SOURCE, frontmatterProblems, skillNames, staleFiles, sync } from './sync-skills.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function project(skills: Record<string, string>, others: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'sync-skills-'));
  const files = { ...Object.fromEntries(Object.entries(skills).map(([name, text]) => [join(SOURCE, name, 'SKILL.md'), text])), ...others };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const SKILL = '---\nname: boilerlift-demo\ndescription: A demo.\n---\n\nBody.\n';

describe('the skills of this project', () => {
  test('should have up-to-date copies: run npm run skills:sync after editing .agents/skills', () => {
    const result = staleFiles(ROOT);

    expect(result).toEqual([]);
  });

  test('should keep only name and description in the frontmatter, the name being the folder name', () => {
    const result = skillNames(ROOT).flatMap((name) => frontmatterProblems(name, readFileSync(join(ROOT, SOURCE, name, 'SKILL.md'), 'utf8')));

    expect(result).toEqual([]);
  });
});

describe('sync', () => {
  test('should write a copy of each skill into .claude/skills', () => {
    const root = project({ 'boilerlift-demo': SKILL });

    sync(root);

    expect(readFileSync(join(root, '.claude/skills/boilerlift-demo/SKILL.md'), 'utf8')).toBe(SKILL);
  });

  test('should report a changed copy, a missing copy and a left-over boilerlift skill', () => {
    const root = project(
      { 'boilerlift-demo': SKILL, 'boilerlift-new': SKILL.replace('demo', 'new') },
      { '.claude/skills/boilerlift-demo/SKILL.md': 'edited', '.claude/skills/boilerlift-old/SKILL.md': 'old' },
    );

    const result = staleFiles(root);

    expect(result).toEqual(['.claude/skills/boilerlift-demo/SKILL.md', '.claude/skills/boilerlift-new/SKILL.md', '.claude/skills/boilerlift-old/SKILL.md']);
  });

  test('should remove a left-over boilerlift skill and keep the user\'s own skills', () => {
    const root = project({ 'boilerlift-demo': SKILL }, { '.claude/skills/boilerlift-old/SKILL.md': 'old', '.claude/skills/mine/SKILL.md': 'mine' });

    sync(root);

    expect(staleFiles(root)).toEqual([]);
    expect(readFileSync(join(root, '.claude/skills/mine/SKILL.md'), 'utf8')).toBe('mine');
  });
});

describe('frontmatterProblems', () => {
  test('should accept name then description', () => {
    const result = frontmatterProblems('boilerlift-demo', SKILL);

    expect(result).toEqual([]);
  });

  test('should reject another key, a name that is not the folder and a name out of the spec', () => {
    const inputs = [
      ['boilerlift-demo', SKILL.replace('---\n\n', 'disable-model-invocation: true\n---\n\n')],
      ['boilerlift-other', SKILL],
      ['BOILERLIFT:demo', SKILL.replace('boilerlift-demo', 'BOILERLIFT:demo')],
    ] as const;

    const results = inputs.map(([name, text]) => frontmatterProblems(name, text).length > 0);

    expect(results).toEqual([true, true, true]);
  });
});
