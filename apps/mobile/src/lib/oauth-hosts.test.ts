import { strictEqual } from 'node:assert';
import { test } from 'node:test';

import { unknownHosts } from './oauth-hosts.ts';

test('only the registered addresses decide whether an app is Claude', () => {
  strictEqual(unknownHosts('https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback'), null);
  strictEqual(unknownHosts('https://evil.com/cb'), 'evil.com');
  strictEqual(unknownHosts('https://claude.ai/cb, https://evil.com/cb'), 'evil.com');
  strictEqual(unknownHosts('https://claude.ai@evil.com/cb'), 'evil.com');
  strictEqual(unknownHosts('https://claude.ai.evil.com/cb'), 'claude.ai.evil.com');
  strictEqual(unknownHosts('http://localhost:3118/callback,http://127.0.0.1/x'), 'localhost');
  strictEqual(unknownHosts('http://claude.ai/cb'), 'claude.ai');
  strictEqual(unknownHosts('myapp://cb'), 'myapp://cb');
});
