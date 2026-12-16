// Mandatory route density declaration and static typography adherence guard (GOVERNANCE-23).
// AST-based (oxc-parser for TS/TSX, postcss for CSS), pure functions, no file I/O:
// used by scripts/check-boundaries.mjs and tested in src/lib/core/boundaries.test.ts.
//
// Enforces six rules across shell/src/ (excluding tests/stories and src/theme/):
//   1. [route-density]     Every src/pages/*.page.tsx must be wired in src/Router.tsx via
//                          densityRoute(path, 'daw' | 'general' | 'reader', element), no raw
//                          route object literal may bypass densityRoute(...), and any errorElement
//                          must wrap in <DensityScope density="daw|general|reader">. Hard zero.
//   2. [control-size-xs]   No JSX component (including generics) may pass size="xs" / size={`xs`}
//                          / size={'xs' as const}. Frozen down-only ratchet.
//   3. [svg-font-size]     JSX `fontSize`, kebab-case `font-size`, and Mantine `fz` attributes
//                          must use var(--type-*), inherit, canonical sm/md (fz only), or a pure
//                          densityFontPx(...) call (never raw numbers, px/rem, or computed exprs).
//   4. [inline-font-size]  Inline style `fontSize` object properties (identifier, quoted, computed,
//                          or shorthand) and imperative `*.style.fontSize =` must use 'inherit',
//                          'var(--type-*)', or a pure densityFontPx(...) call. Frozen ratchet.
//   5. [canvas-font]       Canvas `*.font =` / `*['font'] =` assignments must call pure
//                          densityCanvasFont(...). Frozen ratchet.
//   6. [css-font-size]     CSS `font-size` and `font` shorthand declarations (parsed via postcss,
//                          ignoring stylelint-disable comments) must use inherit, var(--type-*),
//                          or canonical var(--mantine-font-size-sm|md). Frozen ratchet.

import { parseSync } from 'oxc-parser';
import postcss from 'postcss';

const VALID_DENSITIES = new Set(['daw', 'general', 'reader']);
const ALLOWED_TYPE_VAR_RE =
  /^(?:inherit|var\(--type-(?:page|section|sub|body|control|secondary|caption)\))$/;
const ALLOWED_FZ_STRING_RE =
  /^(?:inherit|sm|md|var\(--type-(?:page|section|sub|body|control|secondary|caption)\))$/;
const ALLOWED_CSS_FS_RE =
  /^(?:inherit|var\(--type-(?:page|section|sub|body|control|secondary|caption)\)|var\(--mantine-font-size-(?:sm|md)\))$/;
const TEST_OR_STORY_RE = /\.(test|stories)\.(ts|tsx)$/;

/** Walks every AST node in `root`, invoking `visit(node)` pre-order. */
function walkAst(root, visit) {
  if (!root || typeof root !== 'object') return;
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    visit(node);
    for (const key of Object.keys(node)) {
      if (key === 'type' || key === 'start' || key === 'end' || key === 'loc') continue;
      const val = node[key];
      if (!val || typeof val !== 'object') continue;
      if (Array.isArray(val)) {
        for (let i = val.length - 1; i >= 0; i -= 1) {
          const item = val[i];
          if (item && typeof item === 'object' && typeof item.type === 'string') {
            stack.push(item);
          }
        }
      } else if (typeof val.type === 'string') {
        stack.push(val);
      }
    }
  }
}

/** Unwraps TS type casts / assertions / parenthesized wrappers around an expression. */
function unwrapExpr(node) {
  let cur = node;
  while (cur && typeof cur === 'object') {
    if (
      cur.type === 'ParenthesizedExpression' ||
      cur.type === 'TSAsExpression' ||
      cur.type === 'TSSatisfiesExpression' ||
      cur.type === 'TSNonNullExpression' ||
      cur.type === 'TSTypeAssertion'
    ) {
      cur = cur.expression;
    } else {
      break;
    }
  }
  return cur;
}

/** Extracts a static string value from a Literal or expression-free TemplateLiteral, else null. */
function staticStringValue(node) {
  const expr = unwrapExpr(node);
  if (!expr) return null;
  if (expr.type === 'Literal' && typeof expr.value === 'string') {
    return expr.value;
  }
  if (
    expr.type === 'TemplateLiteral' &&
    Array.isArray(expr.expressions) &&
    expr.expressions.length === 0 &&
    Array.isArray(expr.quasis) &&
    expr.quasis.length === 1
  ) {
    return expr.quasis[0].value?.cooked ?? expr.quasis[0].value?.raw ?? null;
  }
  return null;
}

/** True when `node` (after unwrapping parens/casts) is strictly a direct `fnName(...)` call. */
function isPureCallTo(node, fnName) {
  const expr = unwrapExpr(node);
  return (
    expr?.type === 'CallExpression' &&
    expr.callee?.type === 'Identifier' &&
    expr.callee.name === fnName
  );
}

/** Resolves a static property name from an Object Property key or MemberExpression property. */
function staticPropertyName(propNode, computed) {
  if (!propNode) return null;
  if (!computed && propNode.type === 'Identifier') {
    return propNode.name;
  }
  if (!computed && propNode.type === 'Literal' && typeof propNode.value === 'string') {
    return propNode.value;
  }
  if (computed) {
    return staticStringValue(propNode);
  }
  return null;
}

/** Extracts JSX attribute name as a string (`fontSize`, `font-size`, `fz`, `size`). */
function jsxAttrName(attr) {
  if (!attr?.name) return null;
  if (attr.name.type === 'JSXIdentifier') return attr.name.name;
  return null;
}

/** Unwraps a JSX attribute's value node (Literal or inner expression of JSXExpressionContainer). */
function jsxAttrValueNode(attr) {
  if (!attr?.value) return null;
  if (attr.value.type === 'JSXExpressionContainer') {
    return attr.value.expression;
  }
  return attr.value;
}

function parseTsx(source, filename = 'file.tsx') {
  return parseSync(filename, source, { sourceType: 'module' });
}

/** Normalizes `./pages/Foo.page` (or `.tsx`) to `src/pages/Foo.page.tsx`. */
function normalizePageImport(spec) {
  const m = spec.match(/^\.\/pages\/([A-Za-z0-9_-]+\.page)(?:\.tsx)?$/);
  return m ? `src/pages/${m[1]}.tsx` : null;
}

/** Collects every `src/pages/*.page.tsx` referenced inside an AST subtree, following local helpers. */
function collectPagesInNode(node, topImports, helperBodies, visited = new Set()) {
  const pages = new Set();
  walkAst(node, (n) => {
    if (n.type === 'ImportExpression') {
      const spec = staticStringValue(n.source);
      const p = spec ? normalizePageImport(spec) : null;
      if (p) pages.add(p);
    } else if (n.type === 'Identifier' || n.type === 'JSXIdentifier') {
      const p = topImports.get(n.name);
      if (p) pages.add(p);
    } else if (n.type === 'CallExpression' && n.callee?.type === 'Identifier') {
      const fnName = n.callee.name;
      const body = helperBodies.get(fnName);
      if (body && !visited.has(fnName)) {
        visited.add(fnName);
        for (const p of collectPagesInNode(body, topImports, helperBodies, visited)) {
          pages.add(p);
        }
      }
    }
  });
  return pages;
}

/** Checks whether an AST expression renders `<DensityScope density="daw|general|reader">`. */
function hasLiteralDensityScope(node, constInits, visited = new Set()) {
  const expr = unwrapExpr(node);
  if (!expr) return false;
  if (expr.type === 'Identifier') {
    if (visited.has(expr.name)) return false;
    const init = constInits.get(expr.name);
    if (!init) return false;
    visited.add(expr.name);
    return hasLiteralDensityScope(init, constInits, visited);
  }
  if (expr.type === 'JSXElement' && expr.openingElement?.name?.name === 'DensityScope') {
    const densityAttr = expr.openingElement.attributes?.find(
      (a) => a.type === 'JSXAttribute' && jsxAttrName(a) === 'density'
    );
    const val = densityAttr ? staticStringValue(jsxAttrValueNode(densityAttr)) : null;
    return val !== null && VALID_DENSITIES.has(val);
  }
  return false;
}

/**
 * Verifies `src/Router.tsx` declares an explicit literal `DensityMode` via `densityRoute(...)`
 * for every route entry, wraps any `errorElement` in `<DensityScope density="...">`, and covers
 * every `src/pages/*.page.tsx` file (`GOVERNANCE-23`).
 */
export function checkRouteDensities(routerSource, pageFiles) {
  const violations = [];
  const { program, errors } = parseTsx(routerSource, 'src/Router.tsx');
  if (errors.length > 0) {
    violations.push(
      `[route-density] src/Router.tsx -> failed to parse TSX (${errors[0].message}) (GOVERNANCE-23)`
    );
    return violations;
  }

  const topImports = new Map();
  const helperBodies = new Map();
  const constInits = new Map();

  for (const rawStmt of program.body) {
    const stmt =
      rawStmt.type === 'ExportNamedDeclaration' && rawStmt.declaration
        ? rawStmt.declaration
        : rawStmt;
    if (stmt.type === 'ImportDeclaration') {
      const spec = staticStringValue(stmt.source);
      const pagePath = spec ? normalizePageImport(spec) : null;
      if (pagePath) {
        for (const s of stmt.specifiers ?? []) {
          if (s.local?.name) topImports.set(s.local.name, pagePath);
        }
      }
    } else if (stmt.type === 'FunctionDeclaration' && stmt.id?.name && stmt.body) {
      helperBodies.set(stmt.id.name, stmt.body);
    } else if (stmt.type === 'VariableDeclaration') {
      for (const decl of stmt.declarations ?? []) {
        if (decl.id?.type === 'Identifier' && decl.init) {
          constInits.set(decl.id.name, decl.init);
          if (
            decl.init.type === 'ArrowFunctionExpression' ||
            decl.init.type === 'FunctionExpression'
          ) {
            helperBodies.set(decl.id.name, decl.init.body);
          }
        }
      }
    }
  }

  // Verify any `errorElement:` property inside `densityRoute` wraps in `<DensityScope density="...">`.
  const densityRouteBody = helperBodies.get('densityRoute');
  if (densityRouteBody) {
    walkAst(densityRouteBody, (n) => {
      if (
        n.type === 'Property' &&
        staticPropertyName(n.key, n.computed) === 'errorElement' &&
        !hasLiteralDensityScope(n.value, constInits)
      ) {
        violations.push(
          '[route-density] src/Router.tsx -> errorElement must wrap in <DensityScope density="daw|general|reader"> (GOVERNANCE-23)'
        );
      }
    });
  }

  let routeArray = null;
  walkAst(program, (n) => {
    if (
      !routeArray &&
      n.type === 'CallExpression' &&
      n.callee?.type === 'Identifier' &&
      n.callee.name === 'createBrowserRouter' &&
      n.arguments?.[0]?.type === 'ArrayExpression'
    ) {
      routeArray = n.arguments[0];
    }
  });

  if (!routeArray) {
    violations.push(
      '[route-density] src/Router.tsx -> could not find createBrowserRouter([...]) route table (GOVERNANCE-23)'
    );
    return violations;
  }

  const coveredPages = new Set();
  for (const el of routeArray.elements ?? []) {
    if (!el) continue;
    const call = unwrapExpr(el);
    if (
      call?.type !== 'CallExpression' ||
      call.callee?.type !== 'Identifier' ||
      call.callee.name !== 'densityRoute'
    ) {
      violations.push(
        '[route-density] src/Router.tsx -> route entry must use densityRoute(path, density, element) (GOVERNANCE-23)'
      );
      continue;
    }
    const [pathArg, densityArg, elementArg] = call.arguments ?? [];
    const routePath = staticStringValue(pathArg) ?? '<dynamic>';
    const densityVal = staticStringValue(densityArg);
    if (!densityVal || !VALID_DENSITIES.has(densityVal)) {
      violations.push(
        `[route-density] src/Router.tsx -> route "${routePath}" must pass a literal DensityMode ('daw' | 'general' | 'reader') (GOVERNANCE-23)`
      );
      continue;
    }
    if (elementArg) {
      for (const p of collectPagesInNode(elementArg, topImports, helperBodies)) {
        coveredPages.add(p);
      }
    }
  }

  for (const pageRel of pageFiles) {
    if (!coveredPages.has(pageRel)) {
      violations.push(
        `[route-density] ${pageRel} -> page entry has no declared densityRoute(...) in src/Router.tsx (GOVERNANCE-23)`
      );
    }
  }

  return violations;
}

/** Analyzes one TS/TSX source file in a single AST pass, returning counts for all 4 JS/TSX rules. */
export function scanTsxDensityCounts(source, filename = 'file.tsx') {
  const { program } = parseTsx(source, filename);
  let sizeXs = 0;
  let svgFontSize = 0;
  let inlineFontSize = 0;
  let canvasFont = 0;

  walkAst(program, (node) => {
    if (node.type === 'JSXAttribute') {
      const name = jsxAttrName(node);
      if (name === 'size') {
        const val = staticStringValue(jsxAttrValueNode(node));
        if (val === 'xs') {
          sizeXs += 1;
        }
      } else if (name === 'fontSize' || name === 'font-size' || name === 'fz') {
        const valNode = jsxAttrValueNode(node);
        const str = staticStringValue(valNode);
        const strOk =
          str !== null &&
          (name === 'fz'
            ? ALLOWED_FZ_STRING_RE.test(str.trim())
            : ALLOWED_TYPE_VAR_RE.test(str.trim()));
        if (!strOk && !isPureCallTo(valNode, 'densityFontPx')) {
          svgFontSize += 1;
        }
      }
      return;
    }

    if (node.type === 'ObjectExpression') {
      for (const prop of node.properties ?? []) {
        if (prop.type !== 'Property') continue;
        if (staticPropertyName(prop.key, prop.computed) !== 'fontSize') continue;
        const str = staticStringValue(prop.value);
        const ok =
          (str !== null && ALLOWED_TYPE_VAR_RE.test(str.trim())) ||
          isPureCallTo(prop.value, 'densityFontPx');
        if (!ok) {
          inlineFontSize += 1;
        }
      }
      return;
    }

    if (node.type === 'AssignmentExpression' && node.operator === '=') {
      const left = unwrapExpr(node.left);
      if (left?.type !== 'MemberExpression') return;
      const propName = staticPropertyName(left.property, left.computed);
      if (propName === 'font') {
        if (!isPureCallTo(node.right, 'densityCanvasFont')) {
          canvasFont += 1;
        }
      } else if (propName === 'fontSize') {
        const obj = unwrapExpr(left.object);
        const isStyleTarget =
          (obj?.type === 'Identifier' && obj.name === 'style') ||
          (obj?.type === 'MemberExpression' &&
            staticPropertyName(obj.property, obj.computed) === 'style');
        if (isStyleTarget) {
          const str = staticStringValue(node.right);
          const ok =
            (str !== null && ALLOWED_TYPE_VAR_RE.test(str.trim())) ||
            isPureCallTo(node.right, 'densityFontPx');
          if (!ok) {
            inlineFontSize += 1;
          }
        }
      }
    }
  });

  return { sizeXs, svgFontSize, inlineFontSize, canvasFont };
}

export function countSizeXs(source, filename = 'file.tsx') {
  return scanTsxDensityCounts(source, filename).sizeXs;
}

export function countDisallowedJsxFontSize(source, filename = 'file.tsx') {
  return scanTsxDensityCounts(source, filename).svgFontSize;
}

export function countDisallowedInlineFontSize(source, filename = 'file.tsx') {
  return scanTsxDensityCounts(source, filename).inlineFontSize;
}

export function countDisallowedCanvasFont(source, filename = 'file.tsx') {
  return scanTsxDensityCounts(source, filename).canvasFont;
}

/**
 * Counts CSS `font-size` and `font` shorthand declarations (parsed via postcss, ignoring
 * `stylelint-disable` comments) outside `inherit`, `var(--type-*)`, or canonical
 * `var(--mantine-font-size-sm|md)` (`GOVERNANCE-23`).
 */
export function countDisallowedCssFontSize(cssText) {
  const root = postcss.parse(cssText);
  let count = 0;
  root.walkDecls((decl) => {
    const prop = decl.prop.toLowerCase();
    const val = decl.value.trim();
    if (prop === 'font-size') {
      if (!ALLOWED_CSS_FS_RE.test(val)) {
        count += 1;
      }
    } else if (prop === 'font') {
      if (val !== 'inherit') {
        count += 1;
      }
    }
  });
  return count;
}

function ratchetCount({ tag, rel, count, table, hint }) {
  const violations = [];
  const warnings = [];
  const entry = table && Object.hasOwn(table, rel) ? table[rel] : null;
  const max = entry && Number.isInteger(entry.max) ? entry.max : 0;
  if (count > max) {
    violations.push(`[${tag}] ${rel} -> ${count} match(es) exceed allowed ${max}; ${hint}`);
  } else if (entry && count === 0) {
    warnings.push(`WARNING [${tag}] ${rel} -> no matches left, remove its density-baseline entry`);
  } else if (entry && count < max) {
    warnings.push(
      `WARNING [${tag}] ${rel} -> ${count} match(es), lower max from ${max} to ${count} in scripts/density-baseline.json`
    );
  }
  return { violations, warnings };
}

/** Per-file density/typography checks for TS/TSX files outside `src/theme/` and tests/stories. */
export function checkDensitySource(rel, text, baseline) {
  const violations = [];
  const warnings = [];
  if (TEST_OR_STORY_RE.test(rel) || rel.startsWith('src/theme/')) {
    return { violations, warnings };
  }
  const counts = scanTsxDensityCounts(text, rel);
  const add = (r) => {
    violations.push(...r.violations);
    warnings.push(...r.warnings);
  };
  add(
    ratchetCount({
      tag: 'control-size-xs',
      rel,
      count: counts.sizeXs,
      table: baseline.sizeXs,
      hint: 'remove size="xs"; controls inherit their declared route density automatically (GOVERNANCE-23)',
    })
  );
  add(
    ratchetCount({
      tag: 'svg-font-size',
      rel,
      count: counts.svgFontSize,
      table: baseline.svgFontSize,
      hint: 'use var(--type-*) or densityFontPx(density, role) from src/theme/density instead of raw/computed fontSize/font-size/fz (GOVERNANCE-23)',
    })
  );
  add(
    ratchetCount({
      tag: 'inline-font-size',
      rel,
      count: counts.inlineFontSize,
      table: baseline.inlineFontSize,
      hint: 'use CSS var(--type-*) or densityFontPx(density, role) instead of raw inline/DOM fontSize (GOVERNANCE-23)',
    })
  );
  add(
    ratchetCount({
      tag: 'canvas-font',
      rel,
      count: counts.canvasFont,
      table: baseline.canvasFont,
      hint: 'use densityCanvasFont(density, role, family) from src/theme/density for Canvas ctx.font (GOVERNANCE-23)',
    })
  );
  return { violations, warnings };
}

/** Per-file density/typography checks for CSS files outside `src/theme/`. */
export function checkDensityCss(rel, text, baseline) {
  if (rel.startsWith('src/theme/')) {
    return { violations: [], warnings: [] };
  }
  return ratchetCount({
    tag: 'css-font-size',
    rel,
    count: countDisallowedCssFontSize(text),
    table: baseline.cssFontSize,
    hint: 'use var(--type-page|section|sub|body|control|secondary|caption) or canonical var(--mantine-font-size-sm|md) (GOVERNANCE-23)',
  });
}
