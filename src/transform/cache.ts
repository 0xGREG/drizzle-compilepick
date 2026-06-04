import ts from 'typescript';

export interface FunctionAnalysisResult {
  accessedProperties: Set<string>;
  parameterIndex: number;
}

export class AnalysisCache {
  private functionCache = new Map<string, Map<number, Set<string>>>();

  getCacheKey(symbol: ts.Symbol): string {
    const decls = symbol.getDeclarations();
    if (decls && decls.length > 0) {
      const decl = decls[0];
      const sf = decl.getSourceFile();
      return `${sf.fileName}:${decl.pos}`;
    }
    return symbol.getName();
  }

  getFunctionAnalysis(key: string, paramIndex: number): Set<string> | undefined {
    const fnCache = this.functionCache.get(key);
    if (!fnCache) return undefined;
    return fnCache.get(paramIndex);
  }

  setFunctionAnalysis(key: string, paramIndex: number, properties: Set<string>): void {
    let fnCache = this.functionCache.get(key);
    if (!fnCache) {
      fnCache = new Map();
      this.functionCache.set(key, fnCache);
    }
    fnCache.set(paramIndex, new Set(properties));
  }

  clear(): void {
    this.functionCache.clear();
  }
}
