import { describe, it, expect } from 'vitest';
import { compileAndGetOutput } from './helpers/compile';

describe('relational query API', () => {
  it('rewrites findFirst with columns', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';

        async function main() {
          const hotel = await autoQuery(db).query.hotels.findFirst();
          console.log(hotel.name);
          console.log(hotel.id);
        }
      `,
    });

    // Should contain relational query rewrite with columns
    expect(output).toContain('columns');
    expect(output).toContain('name');
    expect(output).toContain('id');
  });
});
