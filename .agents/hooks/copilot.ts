// GitHub Copilot preToolUse hook (Copilot CLI and cloud agent), wired by .github/hooks/guard.json. The rules live in
// guard.ts. Copilot gives the tool's arguments in toolArgs, an object or a JSON string; the cloud agent, with no user
// to answer, treats "ask" as "deny".
import { asRecord, runHook, strings, type Adapter } from './guard.ts';

export const copilot: Adapter = {
  toCall(input) {
    const event = asRecord(input);
    const args = asRecord(typeof event?.toolArgs === 'string' ? parse(event.toolArgs) : event?.toolArgs);
    if (!event || !args) {
      return undefined;
    }
    switch (event.toolName) {
    case 'bash':
    case 'powershell':
      return typeof args.command === 'string' ? { kind: 'shell', command: args.command } : undefined;
    case 'view':
      return { kind: 'read', paths: strings(...Object.values(args)) };
    case 'grep': {
      // Every argument but the searched text, which may well mention .env.
      const { pattern: _pattern, ...where } = args;
      return { kind: 'search', paths: strings(...Object.values(where)) };
    }
    default:
      return undefined;
    }
  },
  toOutput: (verdict) => ({ permissionDecision: verdict.decision, permissionDecisionReason: verdict.reason }),
};

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

runHook(copilot, import.meta.url);
