import { describe, expect, test } from 'vitest';
import { claude } from '#hooks/claude';
import { codex } from '#hooks/codex';
import { copilot } from '#hooks/copilot';
import { gemini } from '#hooks/gemini';
import { runAdapter } from '#hooks/guard';

const ENV_REASON = 'A .env file holds secrets: never print it. Read .env.example for the variable names.';

describe('claude adapter', () => {
  test('should answer a .env read in the PreToolUse format', () => {
    const input = { tool_name: 'Bash', tool_input: { command: 'cat .env' } };

    const result = runAdapter(claude, input);

    expect(result).toEqual({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: ENV_REASON } });
  });

  test('should ask for a Guarded command and deny the Read and Grep tools on a .env file', () => {
    const inputs = [
      { tool_name: 'Bash', tool_input: { command: 'npx lift publish -t prod --json --yes' } },
      { tool_name: 'Read', tool_input: { file_path: '/project/.env' } },
      { tool_name: 'Grep', tool_input: { pattern: 'KEY', path: '.env.local' } },
      { tool_name: 'Read', tool_input: { file_path: '/project/.env.example' } },
      { tool_name: 'Edit', tool_input: { file_path: '/project/.env' } },
    ];

    const results = inputs.map((input) => (runAdapter(claude, input) as { hookSpecificOutput: { permissionDecision: string } } | undefined)?.hookSpecificOutput.permissionDecision);

    expect(results).toEqual(['ask', 'deny', 'deny', undefined, undefined]);
  });
});

describe('codex adapter', () => {
  test('should deny a shell command that prints a .env file', () => {
    const input = { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'cat .env' } };

    const result = runAdapter(codex, input);

    expect(result).toEqual({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: ENV_REASON } });
  });

  test('should print nothing for a Guarded command, since Codex cannot ask, and nothing for a patch', () => {
    const inputs = [
      { tool_name: 'Bash', tool_input: { command: 'npx lift publish -t prod --json --yes' } },
      { tool_name: 'apply_patch', tool_input: { command: 'cat .env' } },
    ];

    const results = inputs.map((input) => runAdapter(codex, input));

    expect(results).toEqual([undefined, undefined]);
  });
});

describe('copilot adapter', () => {
  test('should read toolArgs as a JSON string or an object', () => {
    const inputs = [
      { toolName: 'bash', toolArgs: '{"command":"cat .env"}' },
      { toolName: 'bash', toolArgs: { command: 'npx lift publish -t prod --json --yes' } },
    ];

    const results = inputs.map((input) => (runAdapter(copilot, input) as { permissionDecision: string } | undefined)?.permissionDecision);

    expect(results).toEqual(['deny', 'ask']);
  });

  test('should deny view and grep on a .env file, but not a grep for the text .env', () => {
    const inputs = [
      { toolName: 'view', toolArgs: { path: '/workspace/.env' } },
      { toolName: 'grep', toolArgs: { pattern: 'KEY', path: '.env.local' } },
      { toolName: 'grep', toolArgs: { pattern: '.env', path: 'src' } },
      { toolName: 'view', toolArgs: { path: '/workspace/.env.example' } },
    ];

    const results = inputs.map((input) => (runAdapter(copilot, input) as { permissionDecision: string } | undefined)?.permissionDecision);

    expect(results).toEqual(['deny', 'deny', undefined, undefined]);
  });

  test('should give the reason in the preToolUse format', () => {
    const input = { toolName: 'bash', toolArgs: { command: 'cat .env' } };

    const result = runAdapter(copilot, input);

    expect(result).toEqual({ permissionDecision: 'deny', permissionDecisionReason: ENV_REASON });
  });
});

describe('gemini adapter', () => {
  test('should deny the shell, read_file, read_many_files and grep_search on a .env file', () => {
    const inputs = [
      { tool_name: 'run_shell_command', tool_input: { command: 'cat .env' } },
      { tool_name: 'read_file', tool_input: { file_path: '.env' } },
      { tool_name: 'read_many_files', tool_input: { include: ['src/**', '.env.local'] } },
      { tool_name: 'grep_search', tool_input: { pattern: 'KEY', include_pattern: '.env*' } },
    ];

    const results = inputs.map((input) => (runAdapter(gemini, input) as { decision: string } | undefined)?.decision);

    expect(results).toEqual(['deny', 'deny', 'deny', 'deny']);
  });

  test('should print nothing for a Guarded command, since Gemini CLI cannot ask', () => {
    const input = { tool_name: 'run_shell_command', tool_input: { command: 'npx lift publish -t prod --json --yes' } };

    const result = runAdapter(gemini, input);

    expect(result).toBeUndefined();
  });

  test('should give the reason in the BeforeTool format', () => {
    const input = { tool_name: 'run_shell_command', tool_input: { command: 'cat .env' } };

    const result = runAdapter(gemini, input);

    expect(result).toEqual({ decision: 'deny', reason: ENV_REASON });
  });
});
