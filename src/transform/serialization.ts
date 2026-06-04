import ts from 'typescript';

const DEFAULT_SERIALIZATION_FUNCTIONS = new Set([
  'JSON.stringify',
  'JSON.parse',
  'console.log',
  'console.dir',
  'console.info',
  'console.warn',
  'console.error',
  'console.debug',
  'console.trace',
  'structuredClone',
  'res.json',
  'res.send',
  'reply.send',
  'ctx.json',
  'Response.json',
]);

export function isSerializationCall(
  callExpr: ts.CallExpression,
  customFunctions?: string[],
): boolean {
  const allFunctions = new Set(DEFAULT_SERIALIZATION_FUNCTIONS);
  if (customFunctions) {
    for (const fn of customFunctions) {
      allFunctions.add(fn);
    }
  }

  const name = getCallName(callExpr.expression);
  if (!name) return false;

  return allFunctions.has(name);
}

function getCallName(expr: ts.Expression): string | null {
  if (ts.isIdentifier(expr)) {
    return expr.text;
  }
  if (ts.isPropertyAccessExpression(expr)) {
    const obj = getCallName(expr.expression);
    if (obj) {
      return `${obj}.${expr.name.text}`;
    }
  }
  return null;
}
