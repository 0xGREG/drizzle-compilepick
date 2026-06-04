import { describe, it, expect } from 'vitest';
import { compileAndGetOutput } from './helpers/compile';

describe('query chain column inclusion', () => {
  it('includes columns used in where clause', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';
        import { eq } from 'drizzle-orm/pg-core';

        async function main() {
          const hotel = await autoQuery(db)
            .select()
            .from(hotels)
            .where(eq(hotels.active, true));
          console.log(hotel.name);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    // active should also be included because it's in the where clause
    expect(output).toContain('hotels.active');
  });

  it('includes columns used in orderBy', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db)
            .select()
            .from(hotels)
            .orderBy(hotels.rating);
          console.log(hotel.name);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.rating');
  });
});
