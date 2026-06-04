import { describe, it, expect } from 'vitest';
import { compileAndGetOutput } from './helpers/compile';

describe('array method tracing', () => {
  it('traces .map() callback access', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const allHotels = await autoQuery(db).select().from(hotels);
          const names = allHotels.map(h => h.name);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).not.toContain('hotels.city');
  });

  it('traces .filter() callback access', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const allHotels = await autoQuery(db).select().from(hotels);
          const active = allHotels.filter(h => h.active);
        }
      `,
    });

    expect(output).toContain('hotels.active');
  });

  it('traces .forEach() callback access', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const allHotels = await autoQuery(db).select().from(hotels);
          allHotels.forEach(h => {
            console.log(h.name, h.city);
          });
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.city');
  });

  it('traces multiple array methods', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const allHotels = await autoQuery(db).select().from(hotels);
          const active = allHotels.filter(h => h.active);
          const names = allHotels.map(h => h.name);
        }
      `,
    });

    expect(output).toContain('hotels.active');
    expect(output).toContain('hotels.name');
  });
});
