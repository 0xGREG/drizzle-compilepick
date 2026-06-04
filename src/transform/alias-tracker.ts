import ts from 'typescript';

export class AliasTracker {
  private aliases = new Map<ts.Symbol, Set<ts.Symbol>>();
  private checker: ts.TypeChecker;

  constructor(checker: ts.TypeChecker) {
    this.checker = checker;
  }

  trackAlias(from: ts.Symbol, to: ts.Symbol): void {
    let set = this.aliases.get(from);
    if (!set) {
      set = new Set();
      this.aliases.set(from, set);
    }
    set.add(to);
  }

  getAliases(symbol: ts.Symbol): Set<ts.Symbol> {
    return this.aliases.get(symbol) ?? new Set();
  }

  findAliasesInScope(
    targetSymbol: ts.Symbol,
    scope: ts.Node,
  ): ts.Symbol[] {
    const aliases: ts.Symbol[] = [];

    const visit = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        if (ts.isIdentifier(node.initializer)) {
          const initSymbol = this.checker.getSymbolAtLocation(node.initializer);
          if (initSymbol === targetSymbol && ts.isIdentifier(node.name)) {
            const aliasSymbol = this.checker.getSymbolAtLocation(node.name);
            if (aliasSymbol) {
              aliases.push(aliasSymbol);
              this.trackAlias(targetSymbol, aliasSymbol);
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };

    ts.forEachChild(scope, visit);
    return aliases;
  }
}
