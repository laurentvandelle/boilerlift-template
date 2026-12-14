import { describe, expect, test } from 'vitest';
import { guard } from '#hooks/guard';

function bash(command: string): unknown {
  return { tool_name: 'Bash', tool_input: { command } };
}

function decision(input: unknown): string | undefined {
  return guard(input)?.hookSpecificOutput.permissionDecision;
}

describe('guard on lift', () => {
  test('should ask when the command publishes', () => {
    const input = bash('npx lift publish --json --yes -t prod');

    const result = decision(input);

    expect(result).toBe('ask');
  });

  test('should ask when clean runs without --dry-run', () => {
    const input = bash('npx lift clean --json --yes -t prod');

    const result = decision(input);

    expect(result).toBe('ask');
  });

  test('should ask when reset runs without --dry-run', () => {
    const input = bash('npx lift reset --target prod --json --yes');

    const result = decision(input);

    expect(result).toBe('ask');
  });

  test('should let reset run when it is a dry run', () => {
    const input = bash('npx lift reset --target prod --dry-run --json');

    const result = decision(input);

    expect(result).toBeUndefined();
  });

  test('should let clean run when it is a dry run', () => {
    const input = bash('npx lift clean --dry-run --json');

    const result = decision(input);

    expect(result).toBeUndefined();
  });

  test('should let deploy run when it targets prod explicitly', () => {
    const inputs = ['npx lift deploy -t prod --json', 'lift deploy --target prod', 'lift --target=prod deploy', 'npx lift -t prod deploy --dry-run --json'];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual([undefined, undefined, undefined, undefined]);
  });

  test('should ask when deploy names no target', () => {
    const input = bash('npx lift deploy --json');

    const result = decision(input);

    expect(result).toBe('ask');
  });

  test('should ask when deploy targets another instance or every target', () => {
    const inputs = ['npx lift deploy -t dev --json', 'npx lift deploy -t prod --all', 'npx lift deploy -t prod -t dev'];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['ask', 'ask', 'ask']);
  });

  test('should check the boilerlift alias, npm exec and the npm scripts like lift', () => {
    const inputs = ['boilerlift publish', 'npm exec -- lift publish', 'npx --yes boilerlift clean', 'npm run deploy', 'npm run n8n:publish -- --yes'];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['ask', 'ask', 'ask', 'ask', 'ask']);
  });

  test('should ask when a Guarded command is chained after a free one', () => {
    const inputs = ['npm run verify && npx lift publish --yes', 'npx lift status; npx lift clean --yes', 'echo y | npx lift publish', 'bash -c "npx lift publish"'];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['ask', 'ask', 'ask', 'ask']);
  });

  test('should let the read-only commands and help run', () => {
    const inputs = ['npx lift ping --json', 'npx lift status --json -t prod', 'npx lift creds sync --json', 'npx lift publish --help', 'npm run verify'];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  test('should not mistake a quoted mention of publish for the command', () => {
    const input = bash('echo "run npx lift publish later"');

    const result = decision(input);

    expect(result).toBeUndefined();
  });
});

describe('guard on lift api', () => {
  test('should let a GET run whatever the case, the form or the place of the target', () => {
    const inputs = [
      'npx lift api GET /workflows --json',
      'lift api get /executions?limit=5 -t prod',
      'npx --yes boilerlift api Get /workflows',
      'npm exec -- lift api GET /workflows',
      'npx lift -t prod api GET /workflows',
      'lift --target prod api GET /workflows',
    ];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
  });

  test('should ask when the method writes to n8n', () => {
    const inputs = [
      'npx lift api POST /workflows \'{"name":"x"}\' --json',
      'lift api put /workflows/1 - -t prod',
      'boilerlift api PATCH /workflows/1 \'{}\'',
      'npm exec -- lift api delete /workflows/1',
      'npx lift -t prod api DELETE /workflows/1',
      'npx lift --target=prod api POST /workflows/1/activate',
    ];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['ask', 'ask', 'ask', 'ask', 'ask', 'ask']);
  });

  test('should ask when the method is missing or unknown', () => {
    const inputs = ['npx lift api', 'npx lift api -t prod', 'lift api FETCH /workflows', 'lift api /workflows'];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['ask', 'ask', 'ask', 'ask']);
  });

  test('should let a GET run without asking when it targets prod', () => {
    const input = bash('lift api GET /workflows -t prod');

    const result = guard(input);

    expect(result).toBeUndefined();
  });

  test('should ask when a GET names another target or every target', () => {
    const inputs = [
      'lift api GET /workflows -t other',
      'lift api GET /workflows --all',
      'lift api GET /workflows -t prod -t dev',
      'npx lift api GET /workflows -t other',
      'npm exec -- lift api GET /workflows --all',
      'boilerlift api GET /workflows --target=other',
      'npx lift ping -t prod --json && lift api GET /workflows -t other',
    ];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['ask', 'ask', 'ask', 'ask', 'ask', 'ask', 'ask']);
  });

  test('should ask when a DELETE runs, whatever the form', () => {
    const inputs = [
      'lift api DELETE /workflows/x',
      'lift api DELETE /workflows/x -t prod',
      'npx lift api DELETE /workflows/x',
      'npm exec -- lift api DELETE /workflows/x',
      'boilerlift api DELETE /workflows/x',
      'npx lift status -t prod --json; lift api DELETE /workflows/x',
    ];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['ask', 'ask', 'ask', 'ask', 'ask', 'ask']);
  });

  test('should give the target reason when a GET names another target', () => {
    const input = bash('lift api GET /workflows -t other');

    const result = guard(input)?.hookSpecificOutput.permissionDecisionReason;

    expect(result).toBe('lift api without -t prod is a Guarded command: it may call another n8n instance. Pass -t prod, or run it only after the user says yes in the chat.');
  });

  test('should give the write reason when a write names another target', () => {
    const input = bash('lift api DELETE /workflows/x -t other');

    const result = guard(input)?.hookSpecificOutput.permissionDecisionReason;

    expect(result).toBe('lift api DELETE is a Guarded command: only GET leaves n8n unchanged. Run it only after the user says yes in the chat.');
  });

  test('should let the help of lift api run', () => {
    const input = bash('npx lift api --help');

    const result = decision(input);

    expect(result).toBeUndefined();
  });
});

describe('guard on .env files', () => {
  test('should deny a command that prints a .env file', () => {
    const inputs = ['cat .env', 'grep KEY .env.local', 'head -n 3 ./config/.env', 'tail .env.production', 'sed -n 1p .env', 'awk 1 < .env', 'less ".env"', 'cat .env*'];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['deny', 'deny', 'deny', 'deny', 'deny', 'deny', 'deny', 'deny']);
  });

  test('should deny printing a .env file even after a Guarded command', () => {
    const input = bash('npx lift publish && cat .env');

    const result = decision(input);

    expect(result).toBe('deny');
  });

  test('should let a command print .env.example or merely use .env', () => {
    const inputs = ['cat .env.example', 'cp .env.example .env', 'ls -a'];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual([undefined, undefined, undefined]);
  });

  test('should deny the Read and Grep tools on a .env file but not on .env.example', () => {
    const inputs = [
      { tool_name: 'Read', tool_input: { file_path: '/project/.env' } },
      { tool_name: 'Grep', tool_input: { pattern: 'KEY', path: '.env.local' } },
      { tool_name: 'Read', tool_input: { file_path: '/project/.env.example' } },
    ];

    const results = inputs.map(decision);

    expect(results).toEqual(['deny', 'deny', undefined]);
  });

  test('should give the reason to Claude Code in the PreToolUse format', () => {
    const input = bash('cat .env');

    const result = guard(input);

    expect(result).toEqual({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: 'A .env file holds secrets: never print it. Read .env.example for the variable names.',
      },
    });
  });
});
