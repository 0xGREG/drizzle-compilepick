import ts from 'typescript';
import { AnalysisCache } from './cache';
import { isAutoQueryCall, getPropertyNamesFromType } from './utils';
import {
  analyzeQueryChain,
  extractColumnsFromChainedMethods,
  QueryChainInfo,
} from './query-chain-analyzer';
import { traceQueryResultUsage, traceArrayResultUsage } from './tracer';
import { rewriteSelectQuery, rewriteRelationalQuery } from './rewriter';
import type { PluginConfig } from './index';

interface AutoQuerySite {
  variableDecl: ts.VariableDeclaration;
  variableSymbol: ts.Symbol;
  queryInfo: QueryChainInfo;
  isArray: boolean;
}

export function createVisitor(
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
  context: ts.TransformationContext,
  cache: AnalysisCache,
  config: PluginConfig,
): ts.Visitor {
  const factory = context.factory;

  // First pass: find all autoQuery call sites in the file
  const sites = findAutoQuerySites(sourceFile, checker);

  if (sites.length === 0) {
    return (node: ts.Node) => node;
  }

  // For each site, analyze and prepare the rewrite
  const rewrites = new Map<ts.VariableDeclaration, ts.Expression>();

  for (const site of sites) {
    const scope = findContainingScope(site.variableDecl);
    if (!scope) continue;

    const traceResult = site.isArray
      ? traceArrayResultUsage(site.variableSymbol, scope, sourceFile, checker, cache, config)
      : traceQueryResultUsage(site.variableSymbol, scope, sourceFile, checker, cache, config);

    let columns = traceResult.accessedColumns;

    // Include columns from WHERE/ORDER BY/GROUP BY clauses
    if (site.queryInfo.queryType === 'select') {
      const chainColumns = extractColumnsFromChainedMethods(
        site.queryInfo.chainedMethods,
        site.queryInfo.tableIdentifier,
        checker,
      );
      for (const col of chainColumns) columns.add(col);
    }

    // If serialization detected or no columns traced, select all table columns
    if (traceResult.needsAllColumns || columns.size === 0) {
      const tableColumns = getTableColumnNames(site.queryInfo, checker);
      if (tableColumns.size > 0) {
        if (traceResult.needsAllColumns) {
          // Serialization: replace traced columns with ALL table columns
          columns = tableColumns;
        } else {
          // No columns traced at all: fall back to all
          columns = tableColumns;
        }
      } else {
        // Try from the result type
        const type = checker.getTypeOfSymbolAtLocation(site.variableSymbol, site.variableDecl);
        let elementType = type;
        if (type.symbol?.name === 'Array' || checker.isArrayType(type)) {
          const typeArgs = (type as ts.TypeReference).typeArguments;
          if (typeArgs && typeArgs.length > 0) {
            elementType = typeArgs[0];
          }
        }
        const typeColumns = getPropertyNamesFromType(elementType, checker);
        if (typeColumns.size > 0) {
          columns = typeColumns;
        }
      }
    }

    // Build the rewritten expression
    let rewritten: ts.Expression;
    if (site.queryInfo.queryType === 'select') {
      rewritten = rewriteSelectQuery(site.queryInfo, columns, factory);
    } else {
      rewritten = rewriteRelationalQuery(site.queryInfo, columns, factory);
    }

    rewrites.set(site.variableDecl, rewritten);
  }

  // Visitor that replaces the variable declarations
  const visitor = (node: ts.Node): ts.Node => {
    if (ts.isVariableDeclaration(node) && rewrites.has(node)) {
      const rewritten = rewrites.get(node)!;
      const initializer = node.initializer;

      let newInitializer: ts.Expression;
      if (initializer && ts.isAwaitExpression(initializer)) {
        newInitializer = factory.createAwaitExpression(rewritten);
      } else {
        newInitializer = rewritten;
      }

      return factory.updateVariableDeclaration(
        node,
        node.name,
        node.exclamationToken,
        node.type,
        newInitializer,
      );
    }

    return ts.visitEachChild(node, visitor, context);
  };

  return visitor;
}

function findAutoQuerySites(
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
): AutoQuerySite[] {
  const sites: AutoQuerySite[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = ts.isAwaitExpression(node.initializer) ? node.initializer.expression : node.initializer;

      // Check if this is an autoQuery chain
      const queryInfo = findAutoQueryInChain(init, checker);
      if (queryInfo && ts.isIdentifier(node.name)) {
        const symbol = checker.getSymbolAtLocation(node.name);
        if (symbol) {
          // Determine if the result is an array
          const type = checker.getTypeOfSymbolAtLocation(symbol, node);
          const isArray = checker.isArrayType(type) || (type.symbol?.name === 'Array');

          sites.push({
            variableDecl: node,
            variableSymbol: symbol,
            queryInfo,
            isArray: isArray ?? false,
          });
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  ts.forEachChild(sourceFile, visit);
  return sites;
}

function findAutoQueryInChain(
  expr: ts.Expression,
  checker: ts.TypeChecker,
): QueryChainInfo | null {
  // Walk the call chain to find autoQuery at the root
  let current = expr;
  let depth = 0;
  const maxDepth = 20;

  while (depth < maxDepth) {
    if (ts.isCallExpression(current)) {
      if (isAutoQueryCall(current, checker)) {
        // Found autoQuery — now analyze the full chain from the top-level expression
        return analyzeQueryChain(expr, checker);
      }

      if (ts.isPropertyAccessExpression(current.expression)) {
        current = current.expression.expression;
      } else {
        current = current.expression;
      }
    } else if (ts.isPropertyAccessExpression(current)) {
      current = current.expression;
    } else {
      break;
    }
    depth++;
  }

  return null;
}

function getTableColumnNames(queryInfo: QueryChainInfo, checker: ts.TypeChecker): Set<string> {
  const columns = new Set<string>();

  if (queryInfo.tableIdentifier) {
    const tableType = checker.getTypeAtLocation(queryInfo.tableIdentifier);
    const props = tableType.getProperties();
    for (const prop of props) {
      const name = prop.getName();
      // Skip internal drizzle symbols (start with _ or $)
      if (name.startsWith('_') || name.startsWith('$')) continue;
      columns.add(name);
    }
  }

  return columns;
}

function findContainingScope(node: ts.Node): ts.Node | null {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (
      ts.isFunctionDeclaration(current) ||
      ts.isFunctionExpression(current) ||
      ts.isArrowFunction(current) ||
      ts.isMethodDeclaration(current) ||
      ts.isSourceFile(current)
    ) {
      // For functions with a body, use the body (Block)
      if (!ts.isSourceFile(current)) {
        const body = (current as ts.FunctionDeclaration).body;
        if (body) return body;
      }
      return current;
    }
    current = current.parent;
  }
  return null;
}
