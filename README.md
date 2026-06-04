# drizzle-compilepick

TypeScript compiler transformer that analyzes property accesses on Drizzle ORM query results at compile time and rewrites queries to SELECT only the columns that are actually used.

## How It Works

Wrap your Drizzle queries with `autoQuery()`. The compiler transformer traces all property accesses on the result variable across your entire codebase and rewrites the query to only select the columns you use.

```typescript
import { autoQuery } from 'drizzle-compilepick';
import { db } from './db';
import { hotels } from './schema';

// You write:
const hotel = await autoQuery(db).select().from(hotels);
console.log(hotel.name);
console.log(hotel.city);

// Compiler rewrites to:
const hotel = await db.select({ name: hotels.name, city: hotels.city }).from(hotels);
console.log(hotel.name);
console.log(hotel.city);
```

Zero runtime overhead. The `autoQuery` function is completely removed during compilation.

## Setup

```bash
npm install drizzle-compilepick ts-patch
npx ts-patch install
```

Add to your `tsconfig.json`:

```json
{
  "compilerOptions": {
    "strict": true,
    "plugins": [
      { "transform": "drizzle-compilepick/transform" }
    ]
  }
}
```

## Features

### Cross-Function Tracing

The transformer follows your data through function calls across files:

```typescript
// utils.ts
export function formatHotel(hotel: Hotel) {
  return `${hotel.name} (${hotel.city})`;
}

// handler.ts
const hotel = await autoQuery(db).select().from(hotels);
formatHotel(hotel); // traces into formatHotel, finds .name and .city
```

### Destructuring

```typescript
const hotel = await autoQuery(db).select().from(hotels);
const { name, id } = hotel;
// Selects: name, id
```

### Array Methods

```typescript
const hotels = await autoQuery(db).select().from(hotelsTable);
hotels.map(h => h.name);
hotels.filter(h => h.active);
// Selects: name, active
```

### Variable Aliases

```typescript
const hotel = await autoQuery(db).select().from(hotels);
const h = hotel;
h.name; // traced through the alias
// Selects: name
```

### Computed Property Access

```typescript
const key: 'name' | 'city' = getKey();
hotel[key]; // resolves the union type
// Selects: name, city
```

### Serialization Detection

When passed to serialization functions, all columns are selected:

```typescript
const hotel = await autoQuery(db).select().from(hotels);
JSON.stringify(hotel); // selects all columns
```

Default serialization functions: `JSON.stringify`, `console.log`, `res.json`, `res.send`, `reply.send`, `ctx.json`, `Response.json`, `structuredClone`.

### Query Chain Analysis

Columns used in `.where()`, `.orderBy()`, `.groupBy()` are automatically included:

```typescript
const hotel = await autoQuery(db)
  .select()
  .from(hotels)
  .where(eq(hotels.active, true));
hotel.name;
// Selects: name, active (active included from WHERE clause)
```

### Relational Query API

```typescript
const hotel = await autoQuery(db).query.hotels.findFirst();
hotel.name;
hotel.id;
// Rewrites to: db.query.hotels.findFirst({ columns: { name: true, id: true } })
```

## Plugin Options

```json
{
  "transform": "drizzle-compilepick/transform",
  "serializationFunctions": ["customSerialize", "myApp.sendResponse"],
  "warnOnFullSelect": true,
  "verbose": false
}
```

| Option | Default | Description |
|--------|---------|-------------|
| `serializationFunctions` | `[]` | Additional function names that serialize the entire object |
| `warnOnFullSelect` | `false` | Emit a warning when falling back to selecting all columns |
| `verbose` | `false` | Enable verbose logging during compilation |

## Fallback Behavior

If the transformer cannot determine which properties are accessed (e.g., due to an `any` type boundary), it falls back to selecting all columns defined in the table schema.

## License

MIT
