import ts from 'typescript';
import { createVisitor } from './visitor';
import { AnalysisCache } from './cache';

export interface PluginConfig {
  serializationFunctions?: string[];
  warnOnFullSelect?: boolean;
  verbose?: boolean;
}

function transformer(program: ts.Program, config?: PluginConfig): ts.TransformerFactory<ts.SourceFile> {
  const checker = program.getTypeChecker();
  const cache = new AnalysisCache();

  return (context: ts.TransformationContext) => {
    return (sourceFile: ts.SourceFile) => {
      const visitor = createVisitor(sourceFile, checker, context, cache, config ?? {});
      return ts.visitEachChild(sourceFile, visitor, context);
    };
  };
}

export default transformer;
