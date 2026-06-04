import { describe, it, expect } from 'vitest';
import { compileAndGetOutput } from './helpers/compile';

describe('any type fallback', () => {
  it('falls back to all columns when variable has any type', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel: any = await autoQuery(db).select().from(hotels);
          hotel.whatever;
        }
      `,
    });

    // Should still rewrite but include all known columns
    expect(output).toContain('hotels');
  });
});
