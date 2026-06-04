import { describe, it, expect } from 'vitest';
import { compileAndGetOutput } from './helpers/compile';

describe('serialization detection', () => {
  it('detects JSON.stringify and selects all typed columns', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const json = JSON.stringify(hotel);
        }
      `,
    });

    // Should select all columns since JSON.stringify serializes everything
    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.id');
    expect(output).toContain('hotels.city');
    expect(output).toContain('hotels.rating');
    expect(output).toContain('hotels.active');
  });

  it('detects console.log and selects all typed columns', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          console.log(hotel);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.id');
  });
});
