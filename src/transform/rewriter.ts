import ts from 'typescript';
import { QueryChainInfo } from './query-chain-analyzer';

export function rewriteSelectQuery(
  queryInfo: QueryChainInfo,
  columns: Set<string>,
  factory: ts.NodeFactory,
): ts.Expression {
  // Build the select object: { col1: table.col1, col2: table.col2 }
  const tableName = queryInfo.tableIdentifier;
  if (!tableName) {
    // Can't rewrite without table identifier
    return queryInfo.fullChainExpression;
  }

  const selectProperties: ts.PropertyAssignment[] = [];
  for (const col of columns) {
    selectProperties.push(
      factory.createPropertyAssignment(
        factory.createIdentifier(col),
        factory.createPropertyAccessExpression(
          factory.createIdentifier(tableName.text),
          factory.createIdentifier(col),
        ),
      ),
    );
  }

  const selectArg = factory.createObjectLiteralExpression(selectProperties, selectProperties.length > 3);

  // Build: db.select({ ... }).from(table).where(...).orderBy(...)...
  let expr: ts.Expression = queryInfo.dbArg;

  // .select({ col1: table.col1, ... })
  expr = factory.createCallExpression(
    factory.createPropertyAccessExpression(expr, factory.createIdentifier('select')),
    undefined,
    [selectArg],
  );

  // .from(table)
  if (queryInfo.fromCall) {
    expr = factory.createCallExpression(
      factory.createPropertyAccessExpression(expr, factory.createIdentifier('from')),
      undefined,
      [...queryInfo.fromCall.arguments],
    );
  }

  // Re-attach chained methods (.where, .orderBy, .groupBy, etc.)
  for (const method of queryInfo.chainedMethods) {
    expr = factory.createCallExpression(
      factory.createPropertyAccessExpression(expr, factory.createIdentifier(method.name)),
      undefined,
      [...method.args],
    );
  }

  return expr;
}

export function rewriteRelationalQuery(
  queryInfo: QueryChainInfo,
  columns: Set<string>,
  factory: ts.NodeFactory,
): ts.Expression {
  if (!queryInfo.relationalInfo) {
    return queryInfo.fullChainExpression;
  }

  const { tableName, method, existingOptions } = queryInfo.relationalInfo;

  // Build columns object: { name: true, city: true }
  const columnProperties: ts.PropertyAssignment[] = [];
  for (const col of columns) {
    columnProperties.push(
      factory.createPropertyAssignment(
        factory.createIdentifier(col),
        factory.createTrue(),
      ),
    );
  }

  const columnsObj = factory.createObjectLiteralExpression(columnProperties, columnProperties.length > 3);

  // Build options object with columns property
  const optionProperties: ts.PropertyAssignment[] = [
    factory.createPropertyAssignment(
      factory.createIdentifier('columns'),
      columnsObj,
    ),
  ];

  // Preserve existing options (like `with`, `where`, `limit`, etc.)
  if (existingOptions) {
    for (const prop of existingOptions.properties) {
      if (ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name) && prop.name.text !== 'columns') {
        optionProperties.push(prop);
      }
    }
  }

  const optionsArg = factory.createObjectLiteralExpression(optionProperties, true);

  // Build: db.query.tableName.findFirst({ columns: { ... }, ...existingOptions })
  let expr: ts.Expression = queryInfo.dbArg;
  expr = factory.createPropertyAccessExpression(expr, factory.createIdentifier('query'));
  expr = factory.createPropertyAccessExpression(expr, factory.createIdentifier(tableName));
  expr = factory.createCallExpression(
    factory.createPropertyAccessExpression(expr, factory.createIdentifier(method)),
    undefined,
    [optionsArg],
  );

  return expr;
}
