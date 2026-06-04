import { describe, it, expect } from 'vitest';
import { compileAndGetOutput } from './helpers/compile';

describe('variable alias tracking', () => {
  it('tracks simple variable aliases', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const h = hotel;
          console.log(h.name);
          console.log(h.city);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.city');
  });

  it('tracks multiple levels of aliasing', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const h = hotel;
          const h2 = h;
          console.log(h2.rating);
        }
      `,
    });

    expect(output).toContain('hotels.rating');
  });
});
