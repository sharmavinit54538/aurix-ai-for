/** Compare statically declared Axios requests with the checked-in OpenAPI contract. */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

type OpenApi = { paths: Record<string, Record<string, unknown>> };
const root = process.cwd();
const contract = JSON.parse(readFileSync(join(root, "openapi.json"), "utf8")) as OpenApi;
const methods = new Set(["get", "post", "put", "patch", "delete"]);
const routes = Object.entries(contract.paths).flatMap(([path, operations]) =>
  Object.keys(operations)
    .filter((method) => methods.has(method))
    .map((method) => ({ method: method.toUpperCase(), path })),
);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name) ? [path] : [];
  });
}

function requestPath(node: ts.Expression): string | null {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans.map((span) => `{param}${span.literal.text}`).join("");
  }
  return null;
}

function matches(actual: string, declared: string): boolean {
  const a = actual.split("/").filter(Boolean);
  const b = declared.split("/").filter(Boolean);
  return a.length === b.length && a.every((segment, i) =>
    segment === b[i] || /^\{[^/]+\}$/.test(b[i])
  );
}

const checked: Array<{ method: string; path: string; file: string; line: number }> = [];
for (const file of files(join(root, "src"))) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      const object = node.expression.expression.getText(source);
      if (methods.has(method) && /^(apiInstance|publicApiInstance)$/.test(object) && node.arguments[0]) {
        const path = requestPath(node.arguments[0]);
        if (path?.startsWith("/api/")) {
          checked.push({ method: method.toUpperCase(), path: path.split("?")[0],
            file: relative(root, file), line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 });
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

const missing = checked.filter((call) => !routes.some((route) =>
  route.method === call.method && matches(call.path, route.path)
));
console.log(`OpenAPI operations: ${routes.length}; static Axios calls checked: ${checked.length}; unmatched: ${missing.length}`);
for (const call of missing) console.log(`${call.file}:${call.line} ${call.method} ${call.path}`);
if (missing.length) process.exitCode = 1;
