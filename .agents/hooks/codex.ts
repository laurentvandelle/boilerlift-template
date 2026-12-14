// Codex PreToolUse hook, wired by .codex/hooks.json for the shell tool (matched as Bash). The rules live in guard.ts.
// Codex does not support the "ask" decision yet (it ignores it and runs the tool): this adapter prints nothing for a
// Guarded command, which relies on AGENTS.md alone there, and denies a command that would show a .env file.
import { asRecord, runHook, type Adapter } from './guard.ts';

/** The tools that Codex reports with a `tool_input.command` that is not a shell command. */
const NOT_SHELL = new Set(['apply_patch', 'Edit', 'Write']);

export const codex: Adapter = {
  toCall(input) {
    const event = asRecord(input);
    const command = asRecord(event?.tool_input)?.command;
    if (typeof event?.tool_name !== 'string' || NOT_SHELL.has(event.tool_name)) {
      return undefined;
    }
    if (typeof command === 'string') {
      return { kind: 'shell', command };
    }
    return Array.isArray(command) && command.every((word) => typeof word === 'string') ? { kind: 'shell', command: command.join(' ') } : undefined;
  },
  toOutput: (verdict) =>
    verdict.decision === 'deny'
      ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: verdict.reason } }
      : undefined,
};

runHook(codex, import.meta.url);
