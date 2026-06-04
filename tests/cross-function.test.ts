import { describe, it, expect } from 'vitest';
import { compileAndGetOutput } from './helpers/compile';

describe('cross-function tracing', () => {
  it('traces property access through function calls in same file', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels, Hotel } from './schema';

        function formatHotel(hotel: Hotel) {
          return hotel.name + ' in ' + hotel.city;
        }

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const label = formatHotel(hotel);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.city');
  });

  it('traces through nested function calls', () => {
    const output = compileAndGetOutput({
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels, Hotel } from './schema';

        function getLabel(hotel: Hotel) {
          return hotel.name;
        }

        function buildEmail(hotel: Hotel) {
          const label = getLabel(hotel);
          return label + ' rating: ' + hotel.rating;
        }

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const email = buildEmail(hotel);
        }
      `,
    });

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.rating');
  });

  it('traces through cross-file function calls', () => {
    const output = compileAndGetOutput({
      'utils.ts': `
        import { Hotel } from './schema';
        export function formatHotelLabel(hotel: Hotel) {
          return hotel.name + ' (' + hotel.city + ')';
        }
      `,
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';
        import { formatHotelLabel } from './utils';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const label = formatHotelLabel(hotel);
          console.log(hotel.rating);
        }
      `,
    }, 'handler.ts');

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.city');
    expect(output).toContain('hotels.rating');
  });

  it('traces through deeply nested cross-file calls', () => {
    const output = compileAndGetOutput({
      'format.ts': `
        import { Hotel } from './schema';
        export function formatName(hotel: Hotel) {
          return hotel.name;
        }
      `,
      'email.ts': `
        import { Hotel } from './schema';
        import { formatName } from './format';
        export function buildEmail(hotel: Hotel) {
          const name = formatName(hotel);
          return name + ' rating: ' + hotel.rating;
        }
      `,
      'handler.ts': `
        import { autoQuery } from 'drizzle-compilepick';
        import { db } from './db';
        import { hotels } from './schema';
        import { buildEmail } from './email';

        async function main() {
          const hotel = await autoQuery(db).select().from(hotels);
          const email = buildEmail(hotel);
        }
      `,
    }, 'handler.ts');

    expect(output).toContain('hotels.name');
    expect(output).toContain('hotels.rating');
  });
});
