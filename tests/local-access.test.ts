import { describe, it, expect } from 'vitest';
import { compileAndGetOutput } from './helpers/compile';

describe('local property access', () => {
  it('rewrites select to include only accessed columns', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          console.log(hotel.name);
          console.log(hotel.city);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.city');
    expect(output).not.toContain('hotels.rating');
    expect(output).not.toContain('hotels.id');
    expect(output).not.toContain('autoQuery');
  });

  it('handles single property access', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          return hotel.name;
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).not.toContain('hotels.city');
  });

  it('handles property access in expressions', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const isGood = hotel.rating > 4;
          const label = \`Hotel: \${hotel.name}\`;
          const arr = [hotel.id, hotel.city];
        }
      `,
    });

    expect(output).toContain('hotels.rating');
    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.id');
    expect(output).toContain('hotels.city');
  });

  it('handles conditional property access', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          if (hotel.active) {
            console.log(hotel.name);
          }
        }
      `,
    });

    expect(output).toContain('hotels.active');
    expect(output).toContain('hotels.name');
  });

  it('handles optional chaining', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const name = hotel?.name;
        }
      `,
    });

    expect(output).toContain('hotels.name');
  });
});
