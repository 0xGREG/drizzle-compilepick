import ts from 'typescript';
import { AnalysisCache } from './cache';
import { traceSymbolAccess, CrossFunctionContext } from './cross-function';
import type { PluginConfig } from './index';

export interface TraceResult {
  accessedColumns: Set<string>;
  hasAnyBoundary: boolean;
  needsAllColumns: boolean;
  diagnostics: string[];
}

export function traceQueryResultUsage(
  resultSymbol: ts.Symbol,
  scope: ts.Node,
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
  cache: AnalysisCache,
  config: PluginConfig,
): TraceResult {
  const properties = new Set<string>();
  const diagnostics: string[] = [];
  let hasAnyBoundary = false;

  const resultType = checker.getTypeOfSymbolAtLocation(resultSymbol, scope);
  if (resultType.flags & ts.TypeFlags.Any) {
    hasAnyBoundary = true;
  }

  const ctx: CrossFunctionContext = {
    checker,
    cache,
    serializationFunctions: config.serializationFunctions,
    visitedFunctions: new Set(),
  };

  traceSymbolAccess(resultSymbol, scope, properties, ctx);

  return {
    accessedColumns: properties,
    hasAnyBoundary,
    needsAllColumns: ctx.serializationDetected ?? false,
    diagnostics,
  };
}

export function traceArrayResultUsage(
  resultSymbol: ts.Symbol,
  scope: ts.Node,
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
  cache: AnalysisCache,
  config: PluginConfig,
): TraceResult {
  const properties = new Set<string>();
  const diagnostics: string[] = [];

  const ctx: CrossFunctionContext = {
    checker,
    cache,
    serializationFunctions: config.serializationFunctions,
    visitedFunctions: new Set(),
  };

  traceSymbolAccess(resultSymbol, scope, properties, ctx);

  return {
    accessedColumns: properties,
    hasAnyBoundary: false,
    needsAllColumns: ctx.serializationDetected ?? false,
    diagnostics,
  };
}
