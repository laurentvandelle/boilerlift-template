// Gemini CLI BeforeTool hook, wired by .gemini/settings.json. The rules live in guard.ts.
// Gemini CLI hooks can allow or deny, not ask: this adapter prints nothing for a Guarded command, which relies on
// AGENTS.md alone there, and denies a call that would show a .env file.
import { asRecord, runHook, strings, type Adapter } from './guard.ts';

export const gemini: Adapter = {
  toCall(input) {
    const event = asRecord(input);
    const args = asRecord(event?.tool_input);
    if (!event || !args) {
      return undefined;
    }
    switch (event.tool_name) {
    case 'run_shell_command':
      return typeof args.command === 'string' ? { kind: 'shell', command: args.command } : undefined;
    case 'read_file':
      return { kind: 'read', paths: strings(args.file_path) };
    case 'read_many_files':
      return { kind: 'read', paths: Array.isArray(args.include) ? strings(...(args.include as unknown[])) : [] };
    case 'grep_search':
    case 'search_file_content':
      return { kind: 'search', paths: strings(args.dir_path, args.include_pattern, args.include) };
    default:
      return undefined;
    }
  },
  toOutput: (verdict) => (verdict.decision === 'deny' ? { decision: 'deny', reason: verdict.reason } : undefined),
};

runHook(gemini, import.meta.url);
