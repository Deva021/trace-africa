// Module-resolution hooks for `node --test`: lets unit tests import app TypeScript
// modules the way Next.js resolves them. Node strips the types itself; this only adds
//   * the "@/..." alias (apps/web/src/...), and
//   * extensionless relative imports from .ts files ("./schemas" -> "./schemas.ts").
// No transpilation, no new dependency. Only modules without JSX can be imported.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SRC_ROOT = new URL("../../apps/web/src/", import.meta.url);
const CANDIDATE_SUFFIXES = [".ts", "/index.ts"];
const HAS_EXTENSION = /\.[cm]?[jt]sx?$|\.json$/;

export async function resolve(specifier, context, nextResolve) {
  let base = null;
  if (specifier.startsWith("@/")) {
    base = new URL(specifier.slice(2), SRC_ROOT);
  } else if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.endsWith(".ts")) {
    base = new URL(specifier, context.parentURL);
  }
  if (!base) {
    return nextResolve(specifier, context);
  }
  if (!HAS_EXTENSION.test(base.pathname)) {
    for (const suffix of CANDIDATE_SUFFIXES) {
      const candidate = new URL(base.href + suffix);
      if (existsSync(fileURLToPath(candidate))) {
        return nextResolve(candidate.href, context);
      }
    }
  }
  return nextResolve(base.href, context);
}
