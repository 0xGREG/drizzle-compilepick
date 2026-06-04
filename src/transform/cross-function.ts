import ts from 'typescript';
import { AnalysisCache } from './cache';
import { isInNodeModules, getPropertyNamesFromType } from './utils';
import { isSerializationCall } from './serialization';

export interface CrossFunctionContext {
  checker: ts.TypeChecker;
  cache: AnalysisCache;
  serializationFunctions?: string[];
  visitedFunctions: Set<string>;
  serializationDetected?: boolean;
}

export function analyzeFunctionParameterAccess(
  funcDecl: ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction | ts.MethodDeclaration,
  paramIndex: number,
  ctx: CrossFunctionContext,
): Set<string> {
  const funcSymbol = funcDecl.name ? ctx.checker.getSymbolAtLocation(funcDecl.name) : null;
  const cacheKey = funcSymbol ? ctx.cache.getCacheKey(funcSymbol) : `anon:${funcDecl.getStart()}:${funcDecl.getSourceFile().fileName}`;

  // Check cache
  const cached = ctx.cache.getFunctionAnalysis(cacheKey, paramIndex);
  if (cached) return new Set(cached);

  // Prevent infinite recursion
  const visitKey = `${cacheKey}:${paramIndex}`;
  if (ctx.visitedFunctions.has(visitKey)) return new Set();
  ctx.visitedFunctions.add(visitKey);

  const params = funcDecl.parameters;
  if (paramIndex >= params.length) return new Set();

  const param = params[paramIndex];
  const paramName = param.name;

  const properties = new Set<string>();

  if (ts.isIdentifier(paramName)) {
    const paramSymbol = ctx.checker.getSymbolAtLocation(paramName);
    if (paramSymbol && funcDecl.body) {
      traceSymbolAccess(paramSymbol, funcDecl.body, properties, ctx);
    }
  } else if (ts.isObjectBindingPattern(paramName)) {
    // Destructured parameter
    for (const element of paramName.elements) {
      if (element.dotDotDotToken) {
        // Rest element — need to trace what properties are accessed on the rest
        if (ts.isIdentifier(element.name)) {
          const restSymbol = ctx.checker.getSymbolAtLocation(element.name);
          if (restSymbol && funcDecl.body) {
            traceSymbolAccess(restSymbol, funcDecl.body, properties, ctx);
          }
        }
      } else {
        const propName = element.propertyName
          ? (ts.isIdentifier(element.propertyName) ? element.propertyName.text : null)
          : (ts.isIdentifier(element.name) ? element.name.text : null);
        if (propName) {
          properties.add(propName);
        }
      }
    }
  }

  // Cache and return
  ctx.cache.setFunctionAnalysis(cacheKey, paramIndex, properties);
  ctx.visitedFunctions.delete(visitKey);

  return properties;
}

export function traceSymbolAccess(
  symbol: ts.Symbol,
  scope: ts.Node,
  properties: Set<string>,
  ctx: CrossFunctionContext,
): void {
  const visit = (node: ts.Node): void => {
    // Direct property access: symbol.prop
    if (ts.isPropertyAccessExpression(node)) {
      if (ts.isIdentifier(node.expression)) {
        const exprSymbol = ctx.checker.getSymbolAtLocation(node.expression);
        if (exprSymbol === symbol) {
          properties.add(node.name.text);
        }
      }
    }

    // Optional chaining: symbol?.prop
    if (ts.isPropertyAccessExpression(node) && node.questionDotToken) {
      if (ts.isIdentifier(node.expression)) {
        const exprSymbol = ctx.checker.getSymbolAtLocation(node.expression);
        if (exprSymbol === symbol) {
          properties.add(node.name.text);
        }
      }
    }

    // Element access: symbol[key]
    if (ts.isElementAccessExpression(node)) {
      if (ts.isIdentifier(node.expression)) {
        const exprSymbol = ctx.checker.getSymbolAtLocation(node.expression);
        if (exprSymbol === symbol) {
          resolveElementAccessProperties(node, ctx.checker, properties);
        }
      }
    }

    // Destructuring: const { a, b } = symbol
    if (ts.isVariableDeclaration(node) && node.initializer) {
      if (ts.isIdentifier(node.initializer)) {
        const initSymbol = ctx.checker.getSymbolAtLocation(node.initializer);
        if (initSymbol === symbol) {
          if (ts.isObjectBindingPattern(node.name)) {
            collectDestructuredProperties(node.name, scope, properties, ctx);
          } else if (ts.isIdentifier(node.name)) {
            // Alias: const h = symbol
            const aliasSymbol = ctx.checker.getSymbolAtLocation(node.name);
            if (aliasSymbol) {
              traceSymbolAccess(aliasSymbol, scope, properties, ctx);
            }
          }
        }
      }
    }

    // Function call: someFunc(symbol) — trace into the function
    if (ts.isCallExpression(node)) {
      // Check serialization first
      if (isSerializationCall(node, ctx.serializationFunctions)) {
        for (let i = 0; i < node.arguments.length; i++) {
          const arg = node.arguments[i];
          if (ts.isIdentifier(arg)) {
            const argSymbol = ctx.checker.getSymbolAtLocation(arg);
            if (argSymbol === symbol) {
              ctx.serializationDetected = true;
              const type = ctx.checker.getTypeOfSymbolAtLocation(symbol, node);
              const allProps = getPropertyNamesFromType(type, ctx.checker);
              for (const p of allProps) properties.add(p);
              // Don't return early — continue tracing in case type was any
            }
          }
        }
      }

      // Check each argument
      for (let i = 0; i < node.arguments.length; i++) {
        const arg = node.arguments[i];
        if (ts.isIdentifier(arg)) {
          const argSymbol = ctx.checker.getSymbolAtLocation(arg);
          if (argSymbol === symbol) {
            traceIntoFunctionCall(node, i, properties, ctx);
          }
        }
        // Spread in function call: someFunc(...symbol) would be unusual, skip for now
      }
    }

    // Array method callbacks: arr.map(x => x.prop), arr.filter(x => x.prop)
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const methodName = node.expression.name.text;
      const arrayMethods = ['map', 'filter', 'forEach', 'find', 'some', 'every', 'flatMap', 'reduce', 'sort'];

      if (arrayMethods.includes(methodName)) {
        if (ts.isIdentifier(node.expression.expression)) {
          const arrSymbol = ctx.checker.getSymbolAtLocation(node.expression.expression);
          if (arrSymbol === symbol && node.arguments.length > 0) {
            const callback = node.arguments[0];
            traceCallbackParameterAccess(callback, 0, properties, ctx);
          }
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  ts.forEachChild(scope, visit);
}

function collectDestructuredProperties(
  pattern: ts.ObjectBindingPattern,
  scope: ts.Node,
  properties: Set<string>,
  ctx: CrossFunctionContext,
): void {
  for (const element of pattern.elements) {
    if (element.dotDotDotToken) {
      // Rest element: const { a, ...rest } = obj
      if (ts.isIdentifier(element.name)) {
        const restSymbol = ctx.checker.getSymbolAtLocation(element.name);
        if (restSymbol) {
          traceSymbolAccess(restSymbol, scope, properties, ctx);
        }
      }
    } else {
      const propName = element.propertyName
        ? (ts.isIdentifier(element.propertyName) ? element.propertyName.text : null)
        : (ts.isIdentifier(element.name) ? element.name.text : null);

      if (propName) {
        properties.add(propName);
      }
    }
  }
}

function resolveElementAccessProperties(
  node: ts.ElementAccessExpression,
  checker: ts.TypeChecker,
  properties: Set<string>,
): void {
  const argType = checker.getTypeAtLocation(node.argumentExpression);

  if (argType.isStringLiteral()) {
    properties.add(argType.value);
  } else if (argType.isUnion()) {
    for (const t of argType.types) {
      if (t.isStringLiteral()) {
        properties.add(t.value);
      }
    }
  }
}

function traceIntoFunctionCall(
  callExpr: ts.CallExpression,
  argIndex: number,
  properties: Set<string>,
  ctx: CrossFunctionContext,
): void {
  const signature = ctx.checker.getResolvedSignature(callExpr);
  if (!signature) return;

  const decl = signature.getDeclaration();
  if (!decl) return;

  // For external functions, resolve from parameter type
  if (isInNodeModules(decl)) {
    const params = signature.getParameters();
    if (argIndex < params.length) {
      const paramSymbol = params[argIndex];
      const paramType = ctx.checker.getTypeOfSymbolAtLocation(paramSymbol, callExpr);
      const typeProps = getPropertyNamesFromType(paramType, ctx.checker);
      for (const p of typeProps) properties.add(p);
    }
    return;
  }

  // For project functions, trace into the body
  if (
    ts.isFunctionDeclaration(decl) ||
    ts.isFunctionExpression(decl) ||
    ts.isArrowFunction(decl) ||
    ts.isMethodDeclaration(decl)
  ) {
    const accessed = analyzeFunctionParameterAccess(decl, argIndex, ctx);
    for (const p of accessed) properties.add(p);
  }
}

function traceCallbackParameterAccess(
  callback: ts.Expression,
  paramIndex: number,
  properties: Set<string>,
  ctx: CrossFunctionContext,
): void {
  let funcNode: ts.FunctionExpression | ts.ArrowFunction | null = null;

  if (ts.isArrowFunction(callback)) {
    funcNode = callback;
  } else if (ts.isFunctionExpression(callback)) {
    funcNode = callback;
  }

  if (!funcNode) return;

  const params = funcNode.parameters;
  if (paramIndex >= params.length) return;

  const param = params[paramIndex];
  if (!ts.isIdentifier(param.name)) return;

  const paramSymbol = ctx.checker.getSymbolAtLocation(param.name);
  if (!paramSymbol) return;

  const body = funcNode.body;
  if (ts.isBlock(body)) {
    traceSymbolAccess(paramSymbol, body, properties, ctx);
  } else {
    // Expression body: (x) => x.prop
    traceExpressionAccess(paramSymbol, body, properties, ctx);
  }
}

function traceExpressionAccess(
  symbol: ts.Symbol,
  expr: ts.Expression,
  properties: Set<string>,
  ctx: CrossFunctionContext,
): void {
  if (ts.isPropertyAccessExpression(expr)) {
    if (ts.isIdentifier(expr.expression)) {
      const exprSymbol = ctx.checker.getSymbolAtLocation(expr.expression);
      if (exprSymbol === symbol) {
        properties.add(expr.name.text);
      }
    }
    // Recurse into the sub-expression
    traceExpressionAccess(symbol, expr.expression, properties, ctx);
  }

  if (ts.isTemplateExpression(expr)) {
    for (const span of expr.templateSpans) {
      traceExpressionAccess(symbol, span.expression, properties, ctx);
    }
  }

  if (ts.isBinaryExpression(expr)) {
    traceExpressionAccess(symbol, expr.left, properties, ctx);
    traceExpressionAccess(symbol, expr.right, properties, ctx);
  }

  if (ts.isCallExpression(expr)) {
    // Check serialization
    if (isSerializationCall(expr, ctx.serializationFunctions)) {
      for (const arg of expr.arguments) {
        if (ts.isIdentifier(arg)) {
          const argSymbol = ctx.checker.getSymbolAtLocation(arg);
          if (argSymbol === symbol) {
            const type = ctx.checker.getTypeOfSymbolAtLocation(symbol, expr);
            const allProps = getPropertyNamesFromType(type, ctx.checker);
            for (const p of allProps) properties.add(p);
          }
        }
      }
    }
    for (const arg of expr.arguments) {
      traceExpressionAccess(symbol, arg, properties, ctx);
    }
    traceExpressionAccess(symbol, expr.expression, properties, ctx);
  }

  if (ts.isConditionalExpression(expr)) {
    traceExpressionAccess(symbol, expr.condition, properties, ctx);
    traceExpressionAccess(symbol, expr.whenTrue, properties, ctx);
    traceExpressionAccess(symbol, expr.whenFalse, properties, ctx);
  }

  if (ts.isArrayLiteralExpression(expr)) {
    for (const element of expr.elements) {
      traceExpressionAccess(symbol, element, properties, ctx);
    }
  }

  if (ts.isObjectLiteralExpression(expr)) {
    for (const prop of expr.properties) {
      if (ts.isPropertyAssignment(prop)) {
        traceExpressionAccess(symbol, prop.initializer, properties, ctx);
      }
      if (ts.isShorthandPropertyAssignment(prop)) {
        const propSymbol = ctx.checker.getSymbolAtLocation(prop.name);
        if (propSymbol === symbol) {
          // The whole object is being used as a property value
        }
      }
    }
  }

  if (ts.isElementAccessExpression(expr)) {
    if (ts.isIdentifier(expr.expression)) {
      const exprSymbol = ctx.checker.getSymbolAtLocation(expr.expression);
      if (exprSymbol === symbol) {
        resolveElementAccessProperties(expr, ctx.checker, properties);
      }
    }
  }

  if (ts.isParenthesizedExpression(expr)) {
    traceExpressionAccess(symbol, expr.expression, properties, ctx);
  }

  if (ts.isPrefixUnaryExpression(expr)) {
    traceExpressionAccess(symbol, expr.operand, properties, ctx);
  }

  if (ts.isNonNullExpression(expr)) {
    traceExpressionAccess(symbol, expr.expression, properties, ctx);
  }
}
