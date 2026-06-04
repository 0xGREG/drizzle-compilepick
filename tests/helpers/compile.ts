import ts from 'typescript';
import path from 'path';
import transformer from '../../src/transform/index';
import type { PluginConfig } from '../../src/transform/index';

const DRIZZLE_SCHEMA_STUB = `
export interface Column<T = any> {
  $type: T;
  $brand: 'Column';
}

export const hotels = {
  id: {} as Column<number>,
  name: {} as Column<string>,
  city: {} as Column<string>,
  rating: {} as Column<number>,
  active: {} as Column<boolean>,
  address: {} as Column<string>,
  createdAt: {} as Column<Date>,
};

export const events = {
  id: {} as Column<number>,
  title: {} as Column<string>,
  hotelId: {} as Column<number>,
  date: {} as Column<Date>,
  description: {} as Column<string>,
};

export const rooms = {
  id: {} as Column<number>,
  number: {} as Column<string>,
  hotelId: {} as Column<number>,
  floor: {} as Column<number>,
  capacity: {} as Column<number>,
};

export interface Hotel {
  id: number;
  name: string;
  city: string;
  rating: number;
  active: boolean;
  address: string;
  createdAt: Date;
}

export interface Event {
  id: number;
  title: string;
  hotelId: number;
  date: Date;
  description: string;
}

export interface Room {
  id: number;
  number: string;
  hotelId: number;
  floor: number;
  capacity: number;
}
`;

const AUTOQUERY_STUB = `
export function autoQuery<T>(db: T): T {
  return db;
}
`;

const DB_STUB = `
export const db: any = {};
`;

const DRIZZLE_CORE_STUB = `
export function eq(a: any, b: any): any { return {}; }
`;

interface CompileOptions {
  config?: PluginConfig;
  target?: string;
}

export function compileWithTransformer(
  files: Record<string, string>,
  options?: CompileOptions,
): Record<string, string> {
  const fileMap = new Map<string, string>();

  // Add stub files
  fileMap.set('/project/node_modules/drizzle-compilepick/index.d.ts', AUTOQUERY_STUB);
  fileMap.set('/project/node_modules/drizzle-orm/pg-core/index.d.ts', DRIZZLE_CORE_STUB);
  fileMap.set('/project/schema.ts', DRIZZLE_SCHEMA_STUB);
  fileMap.set('/project/db.ts', DB_STUB);

  // Add user files
  for (const [name, content] of Object.entries(files)) {
    const normalizedName = name.startsWith('/') ? name : `/project/${name}`;
    fileMap.set(normalizedName, content);
  }

  const compilerOptions: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS,
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
    noEmit: false,
    declaration: false,
    sourceMap: false,
    outDir: '/project/dist',
    rootDir: '/project',
    moduleResolution: ts.ModuleResolutionKind.Node10,
    lib: ['lib.es2020.d.ts'],
  };

  const compilerHost = createVirtualHost(fileMap, compilerOptions);
  const fileNames = Array.from(fileMap.keys()).filter(
    f => f.endsWith('.ts') && !f.endsWith('.d.ts') && !f.includes('node_modules'),
  );

  const program = ts.createProgram(fileNames, compilerOptions, compilerHost);

  const transformerFactory = transformer(program, options?.config);

  const outputs: Record<string, string> = {};

  program.emit(undefined, (fileName, text) => {
    outputs[fileName] = text;
  }, undefined, false, {
    before: [transformerFactory],
  });

  return outputs;
}

export function compileAndGetOutput(
  files: Record<string, string>,
  targetFile?: string,
  options?: CompileOptions,
): string {
  const outputs = compileWithTransformer(files, options);

  // Find the target output
  const target = targetFile ?? Object.keys(files)[0];
  const baseName = target.replace('.ts', '.js');

  for (const [fileName, content] of Object.entries(outputs)) {
    if (fileName.includes(baseName) || fileName.endsWith(baseName)) {
      return content;
    }
  }

  // Return all outputs concatenated if target not found
  return Object.values(outputs).join('\n---\n');
}

function createVirtualHost(
  fileMap: Map<string, string>,
  options: ts.CompilerOptions,
): ts.CompilerHost {
  const defaultHost = ts.createCompilerHost(options);

  return {
    getSourceFile(fileName, languageVersion) {
      const content = fileMap.get(fileName);
      if (content !== undefined) {
        return ts.createSourceFile(fileName, content, languageVersion, true);
      }
      return defaultHost.getSourceFile(fileName, languageVersion);
    },
    getDefaultLibFileName: (opts) => defaultHost.getDefaultLibFileName(opts),
    writeFile: (_name, _text) => {},
    getCurrentDirectory: () => '/project',
    getCanonicalFileName: (fileName) => fileName,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists(fileName) {
      if (fileMap.has(fileName)) return true;
      return defaultHost.fileExists(fileName);
    },
    readFile(fileName) {
      const content = fileMap.get(fileName);
      if (content !== undefined) return content;
      return defaultHost.readFile(fileName);
    },
    resolveModuleNames(moduleNames, containingFile) {
      return moduleNames.map(name => {
        if (name === 'drizzle-compilepick' || name === 'drizzle-compilepick/index') {
          return {
            resolvedFileName: '/project/node_modules/drizzle-compilepick/index.d.ts',
            isExternalLibraryImport: true,
          };
        }
        if (name === 'drizzle-orm/pg-core') {
          return {
            resolvedFileName: '/project/node_modules/drizzle-orm/pg-core/index.d.ts',
            isExternalLibraryImport: true,
          };
        }
        if (name === './schema' || name === './schema.ts') {
          return { resolvedFileName: '/project/schema.ts', isExternalLibraryImport: false };
        }
        if (name === './db' || name === './db.ts') {
          return { resolvedFileName: '/project/db.ts', isExternalLibraryImport: false };
        }
        if (name.startsWith('./') || name.startsWith('../')) {
          const dir = path.posix.dirname(containingFile);
          let resolved = path.posix.resolve(dir, name);
          if (!resolved.endsWith('.ts')) resolved += '.ts';
          if (fileMap.has(resolved)) {
            return { resolvedFileName: resolved, isExternalLibraryImport: false };
          }
        }
        return undefined;
      });
    },
  };
}
