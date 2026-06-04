import { describe, it, expect } from 'vitest';
import { compileAndGetOutput } from './helpers/compile';

describe('join query support', () => {
  it('handles basic select with from', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const result = await autoQuery(db).select().from(hotels);
          console.log(result.name);
          console.log(result.city);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.city');
    expect(output).not.toContain('autoQuery');
  });
});
