import { describe, it, expect } from 'vitest';
import { compileAndGetOutput } from './helpers/compile';

describe('computed property access', () => {
  it('resolves string literal type for element access', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const key: 'name' = 'name';
          const val = hotel[key];
        }
      `,
    });

    expect(output).toContain('hotels.name');
  });

  it('resolves union of string literals for element access', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const key: 'name' | 'city' = Math.random() > 0.5 ? 'name' : 'city';
          const val = hotel[key];
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.city');
  });
});
