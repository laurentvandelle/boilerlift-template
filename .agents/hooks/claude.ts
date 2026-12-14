// Claude Code PreToolUse hook, wired by .claude/settings.json. The rules live in guard.ts.
import { asRecord, runHook, strings, type Adapter } from './guard.ts';

export const claude: Adapter = {
  toCall(input) {
    const event = asRecord(input);
    const args = asRecord(event?.tool_input);
    if (!event || !args) {
      return undefined;
    }
    switch (event.tool_name) {
    case 'Bash':
      return typeof args.command === 'string' ? { kind: 'shell', command: args.command } : undefined;
    case 'Read':
      return { kind: 'read', paths: strings(args.file_path) };
    case 'Grep':
      return { kind: 'search', paths: strings(args.path, args.glob) };
    default:
      return undefined;
    }
  },
  toOutput: (verdict) => ({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: verdict.decision, permissionDecisionReason: verdict.reason },
  }),
};

runHook(claude, import.meta.url);
