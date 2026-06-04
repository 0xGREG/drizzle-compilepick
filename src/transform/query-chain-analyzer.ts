import ts from 'typescript';

export interface QueryChainInfo {
  dbArg: ts.Expression;
  queryType: 'select' | 'relational';
  tableIdentifier: ts.Identifier | null;
  fromCall: ts.CallExpression | null;
  chainedMethods: ChainedMethod[];
  relationalInfo: RelationalInfo | null;
  fullChainExpression: ts.Expression;
}

export interface ChainedMethod {
  name: string;
  call: ts.CallExpression;
  args: readonly ts.Expression[];
}

export interface RelationalInfo {
  tableName: string;
  method: 'findFirst' | 'findMany';
  existingOptions: ts.ObjectLiteralExpression | null;
}

export function analyzeQueryChain(
  expr: ts.Expression,
  checker: ts.TypeChecker,
): QueryChainInfo | null {
  const chain = flattenCallChain(expr);
  if (chain.length === 0) return null;

  const relational = tryParseRelationalQuery(chain, checker);
  if (relational) return relational;

  return tryParseSelectQuery(chain, checker);
}

function flattenCallChain(expr: ts.Expression): Array<{ call: ts.CallExpression; methodName: string | null }> {
  const result: Array<{ call: ts.CallExpression; methodName: string | null }> = [];
  let current = expr;

  while (ts.isCallExpression(current)) {
    const callExpr = current;
    let methodName: string | null = null;

    if (ts.isPropertyAccessExpression(callExpr.expression)) {
      methodName = callExpr.expression.name.text;
      result.unshift({ call: callExpr, methodName });
      current = callExpr.expression.expression;
    } else {
      result.unshift({ call: callExpr, methodName: null });
      break;
    }
  }

  return result;
}

function tryParseRelationalQuery(
  chain: Array<{ call: ts.CallExpression; methodName: string | null }>,
  _checker: ts.TypeChecker,
): QueryChainInfo | null {
  // Pattern: autoQuery(db).query.tableName.findFirst({...})
  // AST structure:
  // CallExpr(                                    -- findFirst()
  //   PropAccess(                                -- .findFirst
  //     PropAccess(                              -- .hotels
  //       PropAccess(                            -- .query
  //         CallExpr(autoQuery, [db])            -- autoQuery(db)
  //       , "query")
  //     , "hotels")
  //   , "findFirst")
  // , [{...}])

  if (chain.length === 0) return null;

  // The top-level call must be findFirst or findMany
  const topCall = chain[chain.length - 1];
  if (topCall.methodName !== 'findFirst' && topCall.methodName !== 'findMany') return null;

  // Walk the expression tree from the top call
  const topExpr = topCall.call.expression;
  if (!ts.isPropertyAccessExpression(topExpr)) return null;

  // topExpr.name = "findFirst"
  // topExpr.expression = autoQuery(db).query.hotels
  const beforeFindFirst = topExpr.expression;
  if (!ts.isPropertyAccessExpression(beforeFindFirst)) return null;

  const tableName = beforeFindFirst.name.text; // "hotels"
  const beforeTable = beforeFindFirst.expression;
  if (!ts.isPropertyAccessExpression(beforeTable)) return null;

  if (beforeTable.name.text !== 'query') return null;

  // beforeTable.expression should be autoQuery(db) (a CallExpression)
  const autoQueryCall = beforeTable.expression;
  if (!ts.isCallExpression(autoQueryCall)) return null;
  if (autoQueryCall.arguments.length === 0) return null;

  const dbArg = autoQueryCall.arguments[0];

  let existingOptions: ts.ObjectLiteralExpression | null = null;
  if (topCall.call.arguments.length > 0 && ts.isObjectLiteralExpression(topCall.call.arguments[0])) {
    existingOptions = topCall.call.arguments[0];
  }

  return {
    dbArg,
    queryType: 'relational',
    tableIdentifier: null,
    fromCall: null,
    chainedMethods: [],
    relationalInfo: {
      tableName,
      method: topCall.methodName as 'findFirst' | 'findMany',
      existingOptions,
    },
    fullChainExpression: topCall.call,
  };
}

function tryParseSelectQuery(
  chain: Array<{ call: ts.CallExpression; methodName: string | null }>,
  _checker: ts.TypeChecker,
): QueryChainInfo | null {
  // Pattern: autoQuery(db).select().from(table).where(...).orderBy(...)
  // chain: [autoQuery(db), .select(), .from(table), .where(...), .orderBy(...)]

  let dbArg: ts.Expression | null = null;
  let tableIdentifier: ts.Identifier | null = null;
  let fromCall: ts.CallExpression | null = null;
  let hasSelect = false;
  const chainedMethods: ChainedMethod[] = [];

  for (const item of chain) {
    if (item.methodName === null) {
      // This is the autoQuery(db) call
      if (item.call.arguments.length > 0) {
        dbArg = item.call.arguments[0];
      }
    } else if (item.methodName === 'select') {
      hasSelect = true;
    } else if (item.methodName === 'from') {
      fromCall = item.call;
      if (item.call.arguments.length > 0) {
        const arg = item.call.arguments[0];
        if (ts.isIdentifier(arg)) {
          tableIdentifier = arg;
        }
      }
    } else {
      chainedMethods.push({
        name: item.methodName,
        call: item.call,
        args: item.call.arguments,
      });
    }
  }

  if (!dbArg || !hasSelect) return null;

  return {
    dbArg,
    queryType: 'select',
    tableIdentifier,
    fromCall,
    chainedMethods,
    relationalInfo: null,
    fullChainExpression: chain[chain.length - 1].call,
  };
}

export function extractColumnsFromChainedMethods(
  methods: ChainedMethod[],
  tableIdentifier: ts.Identifier | null,
  checker: ts.TypeChecker,
): Set<string> {
  const columns = new Set<string>();
  const relevantMethods = ['where', 'orderBy', 'groupBy', 'having'];

  for (const method of methods) {
    if (!relevantMethods.includes(method.name)) continue;

    for (const arg of method.args) {
      extractPropertyAccessesFromExpression(arg, tableIdentifier, checker, columns);
    }
  }

  return columns;
}

function extractPropertyAccessesFromExpression(
  expr: ts.Expression,
  tableIdentifier: ts.Identifier | null,
  checker: ts.TypeChecker,
  result: Set<string>,
): void {
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAccessExpression(node)) {
      if (tableIdentifier && ts.isIdentifier(node.expression)) {
        const exprSymbol = checker.getSymbolAtLocation(node.expression);
        const tableSymbol = checker.getSymbolAtLocation(tableIdentifier);
        if (exprSymbol && tableSymbol && exprSymbol === tableSymbol) {
          result.add(node.name.text);
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(expr);
}
