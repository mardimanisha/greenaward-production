/**
 * Runs fn with one setting changed, then puts the old value back. Uses process.env directly rather than vi.stubEnv:
 * createTestApp swaps process.env for a copy, and vi.unstubAllEnvs then misses the change.
 */
export async function withEnv(name: string, value: string, fn: () => unknown): Promise<void> {
  const before = process.env[name];
  process.env[name] = value;
  try {
    await fn();
  } finally {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  }
}
