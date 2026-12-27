import { describe, expect, test } from 'vitest';
import { guard, type ToolCall } from '#hooks/guard';

function bash(command: string): ToolCall {
  return { kind: 'shell', command };
}

function decision(input: ToolCall): string | undefined {
  return guard(input)?.decision;
}

describe('guard on lift', () => {
  test('should ask when the command publishes', () => {
    const input = bash('npx lift publish --json --yes -t prod');

    const result = decision(input);

    expect(result).toBe('ask');
  });

  test('should ask when the command runs smoke tests', () => {
    const input = bash('npx lift smoke --id 8f2kLq0a -t prod --json --yes');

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

  test('should ask when deploy skips the node check', () => {
    const inputs = ['npx lift deploy -t prod --skip-node-check --json', 'npm run deploy -- -t prod --skip-node-check'];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['ask', 'ask']);
  });

  test('should let deploy skip the node check when it is a dry run on prod', () => {
    const input = bash('npx lift deploy -t prod --dry-run --skip-node-check --json');

    const result = decision(input);

    expect(result).toBeUndefined();
  });

  test('should give both reasons when deploy skips the node check on another target', () => {
    const input = bash('npx lift deploy -t dev --skip-node-check');

    const result = guard(input)?.reason;

    expect(result).toContain('without -t prod');
    expect(result).toContain('--skip-node-check');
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

describe('guard on workflow tests', () => {
  test('should let them run when the command is their npm script', () => {
    const inputs = [
      'npm run test:workflows',
      'npm run test:workflows -- workflows/lead-intake/',
      'npm run test:workflows -- src/workflows/lead-intake/lead-intake.workflow.test.ts',
      'npm run verify && npm run test:workflows',
      'pnpm run test:workflows',
      'yarn test:workflows',
      'npm run verify:all',
    ];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(inputs.map(() => undefined));
  });

  test('should ask when their npm script is given another config or root', () => {
    const inputs = [
      'npm run test:workflows -- --config other.config.ts',
      'npm run test:workflows -- --config=vitest.config.ts',
      'npm run test:workflows -- -c other.config.ts',
      'npm run test:workflows -- --no-config',
      'yarn test:workflows --root src',
    ];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(inputs.map(() => 'ask'));
  });

  test('should ask when Vitest names their config', () => {
    const inputs = [
      'npx vitest run --config vitest.workflows.config.ts',
      'vitest --config=./vitest.workflows.config.ts',
      'npm exec -- vitest run -c vitest.workflows.config.ts',
      './node_modules/.bin/vitest run -c=vitest.workflows.config.ts',
      'npm test -- --config vitest.workflows.config.ts',
    ];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['ask', 'ask', 'ask', 'ask', 'ask']);
  });

  test('should ask when Vitest names a workflow test file', () => {
    const inputs = ['npx vitest run src/workflows/lead-intake/lead-intake.workflow.test.ts', 'npm test -- lead-intake.workflow.test.ts', 'npm run test -- lead-intake.workflow.test.ts'];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['ask', 'ask', 'ask']);
  });

  test('should ask when Vitest runs without the config that leaves them out', () => {
    const inputs = ['npx vitest run --no-config', 'npx vitest run --config other.config.ts', 'npx vitest run --root src', 'npx vitest run --root=src', 'npx vitest run -r src'];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(['ask', 'ask', 'ask', 'ask', 'ask']);
  });

  test('should let the offline tests run', () => {
    const inputs = [
      'npm test',
      'npm run test',
      'npm run verify',
      'npx vitest run',
      'npx vitest run .agents/hooks/guard.test.ts',
      'npm test -- src/workflows/lead-intake/lead-intake.code.test.ts',
      'npx vitest run --config vitest.config.ts',
      'npx vitest --help',
    ];

    const results = inputs.map((command) => decision(bash(command)));

    expect(results).toEqual(inputs.map(() => undefined));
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

    const result = guard(input)?.reason;

    expect(result).toBe('lift api without -t prod is a Guarded command: it may call another n8n instance. Pass -t prod, or run it only after the user says yes in the chat.');
  });

  test('should give the write reason when a write names another target', () => {
    const input = bash('lift api DELETE /workflows/x -t other');

    const result = guard(input)?.reason;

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

  test('should deny reading or searching a .env file but not .env.example', () => {
    const inputs: ToolCall[] = [
      { kind: 'read', paths: ['/project/.env'] },
      { kind: 'search', paths: ['src', '.env.local'] },
      { kind: 'read', paths: ['/project/.env.example'] },
    ];

    const results = inputs.map(decision);

    expect(results).toEqual(['deny', 'deny', undefined]);
  });

  test('should name the file it refuses to read', () => {
    const input: ToolCall = { kind: 'read', paths: ['README.md', '/project/.env'] };

    const result = guard(input);

    expect(result).toEqual({ decision: 'deny', reason: '/project/.env holds secrets: never read a .env file. Read .env.example for the variable names.' });
  });
});
