import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { parseSync } from 'vite';

/** Enough of a statement to read its first two words. */
const STATEMENT_HEAD_CHARS = 40;
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const CLASSES = new Set(['ClassDeclaration', 'ClassExpression']);
const CASTS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion']);

/**
 * Every import a module under `root`'s workspaces uses while it loads although the imported module leads
 * back to it. Loaded first, the imported module runs the user before itself, so the import may not be there
 * yet: Node throws, Vite's module runner hands out `undefined`. That silence is why this reads the source
 * instead of loading the modules. A cycle whose imports are used only inside functions loads from any side
 * and is not reported.
 *
 * Load-time code is what stands at module level, the same-file functions and classes it calls by name, and
 * a function handed straight to a call, stored for later or not. Names are matched without scopes, so a
 * local that shadows an import counts as the import. A barrel that leads back is reported even where the
 * order of its lines happens to load the value in time. Not followed: a method or getter, and a function
 * kept in an object or array, returned, or assigned after its declaration.
 */
export function loadTimeCycleUses(root) {
  const modules = new Map(sourceFiles(root).map((file) => [file, readModule(file)]));
  const found = [];
  for (const file of cycleCandidates(modules)) {
    const { source, imported } = modules.get(file);
    const reported = new Set();
    for (const { name, start } of loadTimeUses(file, source, imported)) {
      const from = imported.get(name);
      if (reported.has(name)) continue;
      reported.add(name);
      const loop = importPath(modules, from, file);
      if (loop === undefined) continue;
      const line = source.slice(0, start).split('\n').length;
      const way = loop.map((module) => relative(root, module)).join(' -> ');
      found.push(`${relative(root, file)}:${line} uses ${name} while loading, from ${way}`);
    }
  }
  return found.sort();
}

function sourceFiles(root) {
  const files = [];
  for (const group of ['packages', 'tools']) {
    if (!existsSync(join(root, group))) continue;
    for (const workspace of readdirSync(join(root, group))) {
      const src = join(root, group, workspace, 'src');
      if (!existsSync(src)) continue;
      for (const path of readdirSync(src, { recursive: true }))
        if (path.endsWith('.ts') && !path.endsWith('.d.ts')) files.push(join(src, path));
    }
  }
  return files;
}

/** The modules `file` loads and the module each imported name comes from. Packages import each other one
 *  way (`tsc --build` refuses a reference cycle), so only relative imports can close a loop. */
function readModule(file) {
  const source = readFileSync(file, 'utf8');
  const loads = new Set();
  const imported = new Map();
  const target = (request) => {
    if (!request?.value.startsWith('.')) return undefined;
    const path = join(dirname(file), request.value).replace(/\.js$/, '.ts');
    return path.endsWith('.ts') && existsSync(path) ? path : undefined;
  };
  const { module } = parseSync(file, source);
  for (const { start, moduleRequest, entries } of module.staticImports) {
    const from = target(moduleRequest);
    if (from === undefined || isTypeStatement(source, start)) continue;
    loads.add(from);
    for (const entry of entries) if (!entry.isType) imported.set(entry.localName.value, from);
  }
  for (const { start, entries } of module.staticExports)
    for (const { moduleRequest } of isTypeStatement(source, start) ? [] : entries) {
      const from = target(moduleRequest);
      if (from !== undefined) loads.add(from);
    }
  return { source, loads, imported };
}

/** Whether a statement is dropped whole at build. `import { type T } from` is not: under
 *  `verbatimModuleSyntax` it still loads its module. */
function isTypeStatement(source, start) {
  return /^(?:import|export)\s+type\b/.test(source.slice(start, start + STATEMENT_HEAD_CHARS));
}

/** The modules left once those that load nothing left are dropped, again and again: every module of a cycle
 *  and those that load one. Spares the rest a syntax tree. */
function cycleCandidates(modules) {
  const left = new Map([...modules].map(([file, { loads }]) => [file, loads.size]));
  const loadedBy = new Map();
  for (const [file, { loads }] of modules)
    for (const from of loads) loadedBy.set(from, [...(loadedBy.get(from) ?? []), file]);
  const done = [...left].filter(([, loads]) => loads === 0).map(([file]) => file);
  for (const file of done) {
    left.delete(file);
    for (const user of loadedBy.get(file) ?? []) {
      left.set(user, left.get(user) - 1);
      if (left.get(user) === 0) done.push(user);
    }
  }
  return left.keys();
}

/** The shortest way from `from` to `to` over imports, both included. */
function importPath(modules, from, to) {
  const cameFrom = new Map([[from, undefined]]);
  for (const module of cameFrom.keys()) {
    if (module === to) {
      const path = [];
      for (let step = to; step !== undefined; step = cameFrom.get(step)) path.unshift(step);
      return path;
    }
    for (const next of modules.get(module)?.loads ?? []) if (!cameFrom.has(next)) cameFrom.set(next, module);
  }
  return undefined;
}

/** The imported names the module's load evaluates, with their offsets. */
function loadTimeUses(file, source, imported) {
  const { program } = parseSync(file, source, { preserveParens: false });
  /** The functions and classes of the code read so far, by name. */
  const declared = new Map();
  const uses = [];
  const ran = new Set();

  const declare = (statements) => {
    for (const statement of statements) {
      const node = statement.declaration ?? statement;
      if (isCode(node)) declared.set(node.id?.name, node);
      if (node.type === 'VariableDeclaration')
        for (const { id, init } of node.declarations)
          if (init && isCode(withoutCast(init))) declared.set(id.name, withoutCast(init));
    }
  };

  /** Follow a callee or an argument into the code the call runs. */
  const run = (node) => {
    const bare = withoutCast(node);
    const code = bare.type === 'Identifier' ? declared.get(bare.name) : bare;
    if (code === undefined || !isCode(code) || ran.has(code)) return;
    ran.add(code);
    if (FUNCTIONS.has(code.type)) {
      visit(code.params);
      visit(code.body);
      return;
    }
    if (code.superClass) run(code.superClass);
    for (const member of code.body.body) {
      if (member.type === 'PropertyDefinition') visit(member.value);
      if (member.kind === 'constructor') run(member.value);
    }
  };

  const visit = (node) => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node?.type !== 'string' || FUNCTIONS.has(node.type)) return;
    switch (node.type) {
      case 'Identifier':
        if (imported.has(node.name)) uses.push({ name: node.name, start: node.start });
        return;
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
        return;
      case 'ExportNamedDeclaration':
        visit(node.declaration);
        return;
      case 'MemberExpression':
        visit(node.object);
        if (node.computed) visit(node.property);
        return;
      case 'Property':
      case 'MethodDefinition':
        if (node.computed) visit(node.key);
        visit(node.value);
        return;
      case 'PropertyDefinition':
        if (node.computed) visit(node.key);
        if (node.static) visit(node.value);
        return;
      case 'TSParameterProperty':
        visit(node.parameter);
        return;
      case 'TSEnumMember':
        visit(node.initializer);
        return;
      case 'Program':
      case 'BlockStatement':
        declare(node.body);
        break;
      case 'TaggedTemplateExpression':
        run(node.tag);
        break;
      case 'CallExpression':
      case 'NewExpression':
        run(node.callee);
        for (const argument of node.arguments) run(argument);
        break;
      default:
        // A type holds no code, bar the enum's and the expression a cast wraps.
        if (node.type.startsWith('TS') && !node.type.startsWith('TSEnum')) {
          visit(node.expression);
          return;
        }
    }
    for (const [field, value] of Object.entries(node)) if (field !== 'implements') visit(value);
  };
  visit(program);
  return uses;
}

function isCode(node) {
  return FUNCTIONS.has(node.type) || CLASSES.has(node.type);
}

function withoutCast(node) {
  return CASTS.has(node.type) ? withoutCast(node.expression) : node;
}
