// For node --test on .ts files without tsx (owner rule: no outside packages): Node 22 strips the types itself
// (--experimental-strip-types); this hook adds '.ts' to relative imports written without an extension.
//   node --experimental-strip-types --import ./scripts/checks/ts-resolve-hook.mjs --test <file>
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
registerHooks({
  resolve(specifier, context, next) {
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[cm]?[jt]s$/.test(specifier) && context.parentURL) {
      const u = new URL(specifier + '.ts', context.parentURL);
      if (existsSync(fileURLToPath(u))) return next(u.href, context);
    }
    return next(specifier, context);
  },
});
