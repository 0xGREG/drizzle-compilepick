import { describe, it, expect } from 'vitest';
import { compileAndGetOutput } from './helpers/compile';

describe('destructuring patterns', () => {
  it('handles basic object destructuring', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const { name, id } = hotel;
          console.log(name, id);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.id');
    expect(output).not.toContain('hotels.city');
    expect(output).not.toContain('hotels.rating');
  });

  it('handles destructuring with rest operator', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const { name, ...rest } = hotel;
          console.log(rest.id);
          console.log(rest.city);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.id');
    expect(output).toContain('hotels.city');
  });

  it('handles renamed destructuring', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const { name: hotelName, city: hotelCity } = hotel;
          console.log(hotelName, hotelCity);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.city');
  });
});
