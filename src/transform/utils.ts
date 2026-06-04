import ts from 'typescript';

export function isAutoQueryCall(node: ts.Node, checker: ts.TypeChecker): boolean {
  if (!ts.isCallExpression(node)) return false;

  const expr = node.expression;
  if (!ts.isIdentifier(expr) || expr.text !== 'autoQuery') return false;

  const symbol = checker.getSymbolAtLocation(expr);
  if (!symbol) return false;

  const declarations = symbol.getDeclarations();
  if (!declarations || declarations.length === 0) return false;

  for (const decl of declarations) {
    const sourceFile = decl.getSourceFile();
    if (sourceFile.fileName.includes('drizzle-compilepick')) {
      return true;
    }
  }

  return true;
}

export function getAutoQueryCallInfo(node: ts.CallExpression): { dbArg: ts.Expression } | null {
  if (node.arguments.length < 1) return null;
  return { dbArg: node.arguments[0] };
}

export function unwrapAwait(node: ts.Node): ts.Node {
  if (ts.isAwaitExpression(node)) {
    return node.expression;
  }
  return node;
}

export function getVariableDeclarationFromStatement(node: ts.Node): ts.VariableDeclaration | null {
  if (ts.isVariableStatement(node)) {
    const decls = node.declarationList.declarations;
    if (decls.length === 1) return decls[0];
  }
  if (ts.isVariableDeclaration(node)) {
    return node;
  }
  return null;
}

export function getPropertyNamesFromType(type: ts.Type, checker: ts.TypeChecker): Set<string> {
  const names = new Set<string>();
  const props = type.getProperties();
  for (const prop of props) {
    names.add(prop.getName());
  }
  return names;
}

export function resolveStringLiteralUnion(type: ts.Type): string[] {
  if (type.isUnion()) {
    const literals: string[] = [];
    for (const t of type.types) {
      if (t.isStringLiteral()) {
        literals.push(t.value);
      }
    }
    return literals;
  }
  if (type.isStringLiteral()) {
    return [type.value];
  }
  return [];
}

export function isInNodeModules(decl: ts.Declaration): boolean {
  return decl.getSourceFile().fileName.includes('node_modules');
}

export function getChainedCalls(expr: ts.Expression): ts.CallExpression[] {
  const calls: ts.CallExpression[] = [];
  let current: ts.Expression = expr;

  while (ts.isCallExpression(current)) {
    calls.unshift(current);
    if (ts.isPropertyAccessExpression(current.expression)) {
      current = current.expression.expression;
    } else {
      break;
    }
  }
  return calls;
}

export function findTableIdentifierInFrom(call: ts.CallExpression): ts.Identifier | null {
  if (call.arguments.length > 0) {
    const arg = call.arguments[0];
    if (ts.isIdentifier(arg)) return arg;
  }
  return null;
}

export function createDiagnostic(
  sourceFile: ts.SourceFile,
  node: ts.Node,
  message: string,
): ts.DiagnosticWithLocation {
  return {
    file: sourceFile,
    start: node.getStart(),
    length: node.getWidth(),
    messageText: message,
    category: ts.DiagnosticCategory.Warning,
    code: 90001,
  };
}
