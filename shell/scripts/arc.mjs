#!/usr/bin/env node
/**
 * Deterministic arc bookkeeping CLI (`arcs/workflow-v2/`).
 *
 * Subcommands (run from `shell/` or repo root):
 *   node scripts/arc.mjs status [arc]
 *   node scripts/arc.mjs lock <arc> <path> --reason "<text>"
 *   node scripts/arc.mjs unlock <arc> <path>
 *   node scripts/arc.mjs check-caps [arc | --check-staged]
 *   node scripts/arc.mjs commit <arc> -m "<message>" --agent <tool> [--dry-run] [--keep-locks]
 *   node scripts/arc.mjs archive <arc> <topic>
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CAPS = {
  'ARC.md': { ceiling: 180, target: 150 },
  'PROGRESS.md': { ceiling: 75, target: 60 },
  'DIGEST.md': { ceiling: 110, target: 100 },
};

const CORE_ARCHIVE_FILES = ['ARC.md', 'PROGRESS.md', 'DIGEST.md', 'RECEIPTS.md'];
const ARTIFACT_PREFIXES = ['SCENARIOS.', 'DESIGN.', 'HANDOFF.', 'CHECKPOINT.', 'AUDIT.', 'MOCK.'];
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
const STAGED_CAP_RE = /^shell\/arcs\/[^/]+\/(ARC|PROGRESS|DIGEST)\.md$/;
const CLOSED_STATE_RE = /^(closed|finished|done|abandoned|archived|completed?)\b/i;
const NEXT_ACTION_HEADING_RE = /^## Next action\b/gm;
const SLEEP_BUFFER = new Int32Array(new SharedArrayBuffer(4));

function sleepMs(ms) {
  Atomics.wait(SLEEP_BUFFER, 0, 0, ms);
}

function localDateIso(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function gitRun(root, args, { encoding = 'utf8', allowFail = false } = {}) {
  const r = spawnSync('git', args, {
    cwd: root,
    encoding,
    maxBuffer: 1 << 26,
  });
  if (r.status !== 0 && !allowFail) {
    throw new Error(`git ${args.join(' ')} failed: ${String(r.stderr || r.stdout || '').trim()}`);
  }
  return r;
}

export function repoRoot(cwd = process.cwd()) {
  const r = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd,
    encoding: 'utf8',
  });
  if (r.status !== 0) {
    throw new Error('not inside a git repository');
  }
  return r.stdout.trim().replace(/\\/g, '/');
}

/**
 * Normalizes a lock or owned path into canonical `shell/`-relative form
 * (`package.json`, `src/theme/`, `../.githooks/pre-commit`), rejecting paths
 * outside the repository.
 */
export function normalizeLockPath(rawPath) {
  let p = String(rawPath ?? '')
    .trim()
    .replace(/^`+|`+$/g, '')
    .replace(/\\/g, '/');
  if (/^[a-zA-Z]:/.test(p) || p.startsWith('//')) {
    throw new Error(`invalid path "${rawPath}"`);
  }
  while (p.startsWith('./')) {
    p = p.slice(2);
  }
  p = p.replace(/\/{2,}/g, '/');
  if (p === 'shell' || p === 'shell/') {
    throw new Error(`path "${rawPath}" cannot lock all of shell/`);
  }
  if (p.startsWith('shell/')) {
    p = p.slice('shell/'.length);
  }
  if (!p || p === '.' || path.posix.isAbsolute(p)) {
    throw new Error(`invalid path "${rawPath}"`);
  }
  const hadTrailingSlash = p.endsWith('/');
  const repoRelRaw = path.posix.normalize(`shell/${p}`);
  const repoRel =
    hadTrailingSlash && !repoRelRaw.endsWith('/') && repoRelRaw !== '.'
      ? `${repoRelRaw}/`
      : repoRelRaw;
  if (repoRel === '.' || repoRel === '..' || repoRel.startsWith('../')) {
    throw new Error(`path "${rawPath}" escapes repository root`);
  }
  if (repoRel === 'shell' || repoRel === 'shell/') {
    throw new Error(`path "${rawPath}" cannot lock all of shell/`);
  }
  if (repoRel.startsWith('shell/')) {
    return repoRel.slice('shell/'.length);
  }
  return `../${repoRel}`;
}

/**
 * Converts a `shell/`-relative or `../`-prefixed path to a git repo-root-relative path.
 */
export function toRepoRelPath(rawPath) {
  const norm = normalizeLockPath(rawPath);
  return path.posix.normalize(`shell/${norm}`);
}

function stripTrailingSlash(p) {
  return p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p;
}

export function pathsEqual(a, b) {
  return stripTrailingSlash(a) === stripTrailingSlash(b);
}

/**
 * True when two repo-relative paths are equal or one is an ancestor directory of the other.
 */
export function pathsOverlap(a, b) {
  const ca = stripTrailingSlash(a);
  const cb = stripTrailingSlash(b);
  return ca === cb || cb.startsWith(`${ca}/`) || ca.startsWith(`${cb}/`);
}

function stripParentheticals(text) {
  let out = '';
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      if (depth > 0) depth -= 1;
    } else if (depth === 0) {
      out += ch;
    }
  }
  return out;
}

function splitPathSegments(text) {
  const segments = [];
  let current = '';
  let braceDepth = 0;
  for (const ch of text) {
    if (ch === '{') braceDepth += 1;
    else if (ch === '}' && braceDepth > 0) braceDepth -= 1;
    if ((ch === ',' || ch === ';') && braceDepth === 0) {
      segments.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) segments.push(current);
  return segments;
}

const PATH_EXT_RE = /\.(?:[cm]?[jt]sx?|json|mdx?|css|py|ya?ml|html|txt|sh)$/i;

function isSkippablePathToken(token) {
  if (!token || /^(none|n\/a|-|shell\/?)$/i.test(token)) return true;
  if (/^\.[A-Za-z0-9.]+$/.test(token)) return true;
  if (/[\s()<>]/.test(token)) return true;
  return !token.includes('/') && !PATH_EXT_RE.test(token);
}

function parsePathList(raw) {
  if (!raw) return [];
  const cleaned = stripParentheticals(raw);
  const items = [];
  for (const segment of splitPathSegments(cleaned)) {
    const seg = segment.trim();
    if (!seg) continue;
    const backtickTokens = Array.from(seg.matchAll(/`([^`]+)`/g), (m) => m[1].trim());
    if (backtickTokens.length > 0) {
      for (const token of backtickTokens) {
        if (isSkippablePathToken(token)) continue;
        try {
          items.push(normalizeLockPath(token));
        } catch {
          // Ignore non-path prose tokens in backticks (e.g., `shell/`).
        }
      }
      continue;
    }
    const bare = seg.replace(/\.+$/, '').trim();
    if (isSkippablePathToken(bare)) continue;
    try {
      items.push(normalizeLockPath(bare));
    } catch {
      // Ignore prose fragments that are not valid repo paths.
    }
  }
  return items;
}

const PARAM_BULLET_RE =
  /^\s*-\s*(?:\*\*)?(Owned paths|Shared paths(?:\s+it may touch)?|Check command)(?:\*\*)?(?:\s*\([^)]*\))?\s*(?:\*\*)?:\s*(?:\*\*)?(.*)$/i;

export function parseArcParameters(arcMd) {
  const lines = arcMd.split(/\r?\n/);
  const ownedSet = new Set();
  const sharedSet = new Set();
  let checkCommand = '';
  let activeList = null;

  for (const line of lines) {
    const paramMatch = line.match(PARAM_BULLET_RE);
    if (paramMatch) {
      const key = paramMatch[1].toLowerCase();
      const rest = paramMatch[2].trim();
      if (key.startsWith('owned')) {
        activeList = 'owned';
        for (const p of parsePathList(rest)) ownedSet.add(p);
      } else if (key.startsWith('shared')) {
        activeList = 'shared';
        for (const p of parsePathList(rest)) sharedSet.add(p);
      } else {
        activeList = null;
        checkCommand = rest;
      }
      continue;
    }

    if (activeList && /^\s{2,}-\s+/.test(line)) {
      const subText = line.replace(/^\s+-\s+/, '');
      if (/\bNOT touched\b/i.test(subText)) continue;
      const target = activeList === 'owned' ? ownedSet : sharedSet;
      for (const p of parsePathList(subText)) target.add(p);
      continue;
    }

    if (!line.trim() || /^\s*[-#]/.test(line)) {
      activeList = null;
    }
  }
  return {
    ownedPaths: Array.from(ownedSet),
    sharedPaths: Array.from(sharedSet),
    checkCommand,
  };
}

export function parseProgress(progressMd) {
  const lines = progressMd.split(/\r?\n/);
  let state = '';
  let currentMilestone = '';
  for (const line of lines) {
    const stateMatch = line.match(/^\s*-\s*State:\s*(.+)$/i);
    if (stateMatch) {
      state = stateMatch[1].trim();
      continue;
    }
    const msMatch = line.match(/^\s*-\s*Current milestone:\s*(.+)$/i);
    if (msMatch) {
      currentMilestone = msMatch[1].trim();
    }
  }
  const plainState = state.replace(/[*_`]/g, '').trim();
  const isClosed = CLOSED_STATE_RE.test(plainState);
  const headingMatches = progressMd.match(NEXT_ACTION_HEADING_RE);
  const nextActionHeadingCount = headingMatches ? headingMatches.length : 0;

  let nextAction = '';
  const nextIdx = lines.findIndex((l) => /^## Next action\b/.test(l));
  if (nextIdx >= 0) {
    const body = [];
    for (let i = nextIdx + 1; i < lines.length; i += 1) {
      if (/^##\s+/.test(lines[i])) break;
      body.push(lines[i]);
    }
    nextAction = body.join('\n').trim();
  }

  return { state, isClosed, currentMilestone, nextAction, nextActionHeadingCount };
}

function cleanTableCell(cell) {
  return cell.trim().replace(/^`+|`+$/g, '');
}

export function parseLocks(locksMd) {
  const lines = locksMd.split(/\r?\n/);
  const rows = [];
  let inSection = false;
  for (const line of lines) {
    if (/^##\s+Active locks\b/i.test(line)) {
      inSection = true;
      continue;
    }
    if (inSection && /^##\s+/.test(line)) {
      break;
    }
    if (!inSection) continue;
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed.split('|').slice(1, -1);
    if (cells.length < 4) continue;
    const first = cleanTableCell(cells[0]);
    if (!first || /^path$/i.test(first) || /^-+$/.test(first)) continue;
    const arc = cleanTableCell(cells[1]);
    const since = cleanTableCell(cells[2]);
    const reason = cells.slice(3).join('|').trim();
    rows.push({
      path: normalizeLockPath(first),
      repoRel: toRepoRelPath(first),
      arc,
      since,
      reason,
      rawLine: line,
    });
  }
  return rows;
}

export function addLockRow(locksMd, { path: lockPath, arc, since, reason }) {
  const lines = locksMd.split(/\r?\n/);
  let inSection = false;
  let lastTableIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (/^##\s+Active locks\b/i.test(lines[i])) {
      inSection = true;
      continue;
    }
    if (inSection && /^##\s+/.test(lines[i])) {
      break;
    }
    if (inSection && lines[i].trim().startsWith('|')) {
      lastTableIdx = i;
    }
  }
  if (lastTableIdx < 0) {
    throw new Error('LOCKS.md is missing an "## Active locks" table');
  }
  const row = `| ${lockPath} | ${arc} | ${since} | ${reason} |`;
  lines.splice(lastTableIdx + 1, 0, row);
  const joined = lines.join('\n');
  return joined.endsWith('\n') ? joined : `${joined}\n`;
}

export function removeLockRow(locksMd, arc, lockPath) {
  const targetRepoRel = toRepoRelPath(lockPath);
  const lines = locksMd.split(/\r?\n/);
  let inSection = false;
  let removed = false;
  const out = [];
  for (const line of lines) {
    if (/^##\s+Active locks\b/i.test(line)) {
      inSection = true;
      out.push(line);
      continue;
    }
    if (inSection && /^##\s+/.test(line)) {
      inSection = false;
    }
    if (inSection && line.trim().startsWith('|')) {
      const cells = line.trim().split('|').slice(1, -1);
      if (cells.length >= 4) {
        const cellPath = cleanTableCell(cells[0]);
        const cellArc = cleanTableCell(cells[1]);
        if (
          cellPath &&
          !/^path$/i.test(cellPath) &&
          !/^-+$/.test(cellPath) &&
          cellArc === arc &&
          pathsEqual(toRepoRelPath(cellPath), targetRepoRel)
        ) {
          removed = true;
          continue;
        }
      }
    }
    out.push(line);
  }
  if (!removed) {
    return null;
  }
  const joined = out.join('\n');
  return joined.endsWith('\n') ? joined : `${joined}\n`;
}

export function countLines(text) {
  if (!text) return 0;
  const lines = text.split(/\r?\n/);
  return lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;
}

export function evaluateCap({ relPath, content, headContent }) {
  const base = path.posix.basename(relPath);
  const spec = CAPS[base];
  const messages = [];
  let ok = true;

  if (base === 'PROGRESS.md') {
    const { nextActionHeadingCount } = parseProgress(content);
    if (nextActionHeadingCount !== 1) {
      ok = false;
      messages.push(
        `FAIL ${relPath}: must have exactly 1 "## Next action" heading (found ${nextActionHeadingCount})`
      );
    }
  }

  if (!spec) {
    return { ok, messages };
  }

  const lines = countLines(content);
  const headLines =
    headContent === null || headContent === undefined ? null : countLines(headContent);

  if (lines > spec.ceiling) {
    if (headLines !== null && headLines > spec.ceiling) {
      if (lines > headLines) {
        ok = false;
        messages.push(
          `FAIL ${relPath}: ${lines} lines exceeds HEAD ratchet ${headLines} (ceiling ${spec.ceiling}, target ${spec.target})`
        );
      } else {
        const over = lines - spec.ceiling;
        messages.push(
          `PASS ${relPath}: ${lines} lines (ratchet <= HEAD ${headLines}; ${over} lines above ceiling ${spec.ceiling}, target ${spec.target})`
        );
      }
    } else {
      ok = false;
      messages.push(
        `FAIL ${relPath}: ${lines} lines exceeds ceiling ${spec.ceiling} (target ${spec.target})`
      );
    }
  } else if (lines > spec.target) {
    messages.push(
      `NOTE ${relPath}: ${lines} lines exceeds target ${spec.target} (ceiling ${spec.ceiling})`
    );
  } else {
    messages.push(`PASS ${relPath}: ${lines}/${spec.ceiling} lines (target ${spec.target})`);
  }

  return { ok, messages };
}

/**
 * Parses `git status --porcelain -uall -z` buffer into structured entries.
 */
export function parsePorcelainZ(buf) {
  const raw = Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf);
  const parts = raw.split('\0');
  const entries = [];
  for (let i = 0; i < parts.length; i += 1) {
    const token = parts[i];
    if (!token) continue;
    const status = token.slice(0, 2);
    const filePath = token.slice(3).replace(/\\/g, '/');
    const isRenameOrCopy =
      status[0] === 'R' || status[0] === 'C' || status[1] === 'R' || status[1] === 'C';
    if (isRenameOrCopy && i + 1 < parts.length) {
      const origPath = parts[i + 1].replace(/\\/g, '/');
      i += 1;
      entries.push({ status, path: filePath, origPath });
    } else {
      entries.push({ status, path: filePath });
    }
  }
  return entries;
}

export function isPathInScope(repoRelPath, scopeRepoRels) {
  const norm = stripTrailingSlash(repoRelPath.replace(/\\/g, '/'));
  for (const entry of scopeRepoRels) {
    const scope = stripTrailingSlash(entry);
    if (norm === scope || norm.startsWith(`${scope}/`)) {
      return true;
    }
  }
  return false;
}

export function formatCommitMessage(message, agent) {
  const trimmed = String(message ?? '').trim();
  const cleanAgent = String(agent ?? '').trim();
  if (!trimmed) {
    throw new Error('commit message must not be empty');
  }
  if (!cleanAgent) {
    throw new Error('--agent <tool> must not be empty');
  }
  if (/^Agent: \S/m.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}\n\nAgent: ${cleanAgent}`;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Rewrites word-boundary references to moved arc files inside moved markdown files
 * without double-prefixing `old/old/`.
 */
export function rewriteMovedMarkdown(content, arc, movedMap) {
  let out = content;
  for (const [oldBase, destRel] of Object.entries(movedMap)) {
    const escBase = escapeRegExp(oldBase);
    const arcPrefixRe = new RegExp(
      `(?<!old\\/)\\barcs\\/${escapeRegExp(arc)}\\/${escBase}\\b`,
      'g'
    );
    out = out.replace(arcPrefixRe, `arcs/${arc}/${destRel}`);
    const bareRe = new RegExp(`(?<![A-Za-z0-9_./-])${escBase}\\b`, 'g');
    out = out.replace(bareRe, destRel);
    const dotSlashRe = new RegExp(`(?<![A-Za-z0-9_./-])\\.\\/${escBase}\\b`, 'g');
    out = out.replace(dotSlashRe, `./${destRel}`);
  }
  return out;
}

function listArcDirs(root) {
  const arcsDir = path.join(root, 'shell', 'arcs');
  if (!existsSync(arcsDir)) return [];
  return readdirSync(arcsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== 'old')
    .map((d) => d.name)
    .sort();
}

function validateArcName(arc, err) {
  if (!SLUG_RE.test(arc)) {
    err(`arc: invalid arc name "${arc}" (must match ${SLUG_RE})`);
    return false;
  }
  return true;
}

function loadArchivedArcFallback(root, arc) {
  const oldDir = path.join(root, 'shell', 'arcs', arc, 'old');
  if (!existsSync(oldDir)) return null;
  const arcFiles = readdirSync(oldDir)
    .filter((f) => /^ARC\..+\.md$/.test(f))
    .sort();
  if (!arcFiles.length) return null;
  const ownedSet = new Set();
  for (const file of arcFiles) {
    const params = parseArcParameters(readFileSync(path.join(oldDir, file), 'utf8'));
    for (const p of params.ownedPaths) ownedSet.add(p);
  }
  return {
    name: arc,
    params: { ownedPaths: Array.from(ownedSet), sharedPaths: [], checkCommand: '' },
  };
}

function loadArc(root, arc) {
  const arcDir = path.join(root, 'shell', 'arcs', arc);
  const arcPath = path.join(arcDir, 'ARC.md');
  if (!existsSync(arcPath)) return null;
  const arcMd = readFileSync(arcPath, 'utf8');
  const params = parseArcParameters(arcMd);
  const progressPath = path.join(arcDir, 'PROGRESS.md');
  const progressMd = existsSync(progressPath) ? readFileSync(progressPath, 'utf8') : null;
  const progress = progressMd !== null ? parseProgress(progressMd) : null;
  return {
    name: arc,
    arcDir,
    params,
    progress,
    isClosed: progress ? progress.isClosed : false,
  };
}

function readLocksFile(root) {
  const locksPath = path.join(root, 'shell', 'arcs', 'LOCKS.md');
  if (!existsSync(locksPath)) {
    throw new Error(`missing ${locksPath}`);
  }
  return { locksPath, content: readFileSync(locksPath, 'utf8') };
}

function makeIo(opts) {
  return {
    out: opts.stdout ?? ((s) => process.stdout.write(`${s}\n`)),
    err: opts.stderr ?? ((s) => process.stderr.write(`${s}\n`)),
  };
}

export function runStatus(args, opts = {}) {
  const root = opts.root ?? repoRoot();
  const { out, err } = makeIo(opts);
  const targetArc = args[0];
  const { content: locksMd } = readLocksFile(root);
  const locks = parseLocks(locksMd);

  if (targetArc) {
    if (!validateArcName(targetArc, err)) {
      return 1;
    }
    const info = loadArc(root, targetArc);
    if (!info) {
      err(`arc: shell/arcs/${targetArc}/ARC.md does not exist.`);
      return 1;
    }
    const held = locks.filter((l) => l.arc === targetArc);
    out(`Arc: ${info.name}`);
    out(`State: ${info.progress?.state || '(none)'}`);
    out(
      `Owned paths: ${info.params.ownedPaths.length ? info.params.ownedPaths.join(', ') : '(none)'}`
    );
    out(
      `Shared paths: ${info.params.sharedPaths.length ? info.params.sharedPaths.join(', ') : '(none)'}`
    );
    out(`Check command: ${info.params.checkCommand || '(none)'}`);
    out(
      `Locks: ${held.length ? held.map((l) => `${l.path} (${l.since}: ${l.reason})`).join('; ') : '(none)'}`
    );
    out(`Next action: ${info.progress?.nextAction || '(none)'}`);
    return 0;
  }

  const arcs = listArcDirs(root)
    .map((name) => loadArc(root, name))
    .filter((a) => a && !a.isClosed);
  out(`Active arcs (${arcs.length}):`);
  if (!arcs.length) {
    out('  (none)');
  } else {
    for (const a of arcs) {
      const state = a.progress?.state || '(no PROGRESS.md)';
      out(`  - ${a.name}: ${state}`);
    }
  }
  out(`Active locks (${locks.length}):`);
  if (!locks.length) {
    out('  (none)');
  } else {
    for (const l of locks) {
      out(`  - ${l.path} [${l.arc}, ${l.since}]: ${l.reason}`);
    }
  }
  return 0;
}

export function runLock(args, opts = {}) {
  const root = opts.root ?? repoRoot();
  const { out, err } = makeIo(opts);
  const reasonIdx = args.indexOf('--reason');
  const reason = reasonIdx >= 0 ? args[reasonIdx + 1] : undefined;
  const positional =
    reasonIdx >= 0 ? args.filter((_, i) => i !== reasonIdx && i !== reasonIdx + 1) : args;
  const [arc, rawPath] = positional;

  if (!arc || !rawPath || !reason || !reason.trim()) {
    err('usage: node scripts/arc.mjs lock <arc> <path> --reason "<text>"');
    return 2;
  }
  if (!validateArcName(arc, err)) {
    return 1;
  }

  const info = loadArc(root, arc);
  if (!info) {
    err(`arc: shell/arcs/${arc}/ARC.md does not exist.`);
    return 1;
  }

  let canonicalPath;
  let targetRepoRel;
  try {
    canonicalPath = normalizeLockPath(rawPath);
    targetRepoRel = toRepoRelPath(rawPath);
  } catch (e) {
    err(`arc: ${e.message}`);
    return 1;
  }

  const { locksPath, content: locksMd } = readLocksFile(root);
  const locks = parseLocks(locksMd);

  for (const row of locks) {
    if (row.arc === arc) {
      if (pathsEqual(row.repoRel, targetRepoRel)) {
        out(`arc: ${arc} already holds lock on ${row.path}`);
        return 0;
      }
      if (pathsOverlap(row.repoRel, targetRepoRel)) {
        err(
          `arc: overlapping lock already held by "${arc}" on ${row.path} (overlaps ${canonicalPath})`
        );
        return 1;
      }
    } else if (pathsOverlap(row.repoRel, targetRepoRel)) {
      err(`arc: collision — ${row.path} is already locked by "${row.arc}" (${row.reason})`);
      return 1;
    }
  }

  for (const otherName of listArcDirs(root)) {
    if (otherName === arc) continue;
    const other = loadArc(root, otherName);
    if (!other || other.isClosed) continue;
    for (const owned of other.params.ownedPaths) {
      const ownedRepoRel = toRepoRelPath(owned);
      if (pathsOverlap(ownedRepoRel, targetRepoRel)) {
        err(`arc: collision — ${canonicalPath} overlaps "${otherName}" owned path ${owned}`);
        return 1;
      }
    }
  }

  const since = opts.today ?? localDateIso();
  const updated = addLockRow(locksMd, {
    path: canonicalPath,
    arc,
    since,
    reason: reason.trim(),
  });
  writeFileSync(locksPath, updated, 'utf8');
  out(`arc: locked ${canonicalPath} for ${arc} (${since})`);
  return 0;
}

export function runUnlock(args, opts = {}) {
  const root = opts.root ?? repoRoot();
  const { out, err } = makeIo(opts);
  const [arc, rawPath] = args;
  if (!arc || !rawPath) {
    err('usage: node scripts/arc.mjs unlock <arc> <path>');
    return 2;
  }
  if (!validateArcName(arc, err)) {
    return 1;
  }

  let canonicalPath;
  let targetRepoRel;
  try {
    canonicalPath = normalizeLockPath(rawPath);
    targetRepoRel = toRepoRelPath(rawPath);
  } catch (e) {
    err(`arc: ${e.message}`);
    return 1;
  }

  const { locksPath, content: locksMd } = readLocksFile(root);
  const updated = removeLockRow(locksMd, arc, canonicalPath);
  if (updated === null) {
    err(`arc: no lock row found for ${arc} on ${canonicalPath}`);
    return 1;
  }

  const statusRes = gitRun(root, [
    'status',
    '--porcelain',
    '-uall',
    '--',
    stripTrailingSlash(targetRepoRel),
  ]);
  if (statusRes.stdout.trim()) {
    err(
      `arc: refusing to unlock dirty path ${canonicalPath} — commit or discard uncommitted changes first`
    );
    return 1;
  }

  writeFileSync(locksPath, updated, 'utf8');
  out(`arc: unlocked ${canonicalPath} for ${arc}`);
  return 0;
}

function readHeadFile(root, repoRelPath) {
  const r = gitRun(root, ['show', `HEAD:${repoRelPath}`], { allowFail: true });
  return r.status === 0 ? r.stdout : null;
}

export function runCheckCaps(args, opts = {}) {
  const root = opts.root ?? repoRoot();
  const { out, err } = makeIo(opts);
  const isStaged = args.includes('--check-staged');

  if (isStaged) {
    const mergeHeadRes = gitRun(root, ['rev-parse', '--git-path', 'MERGE_HEAD'], {
      allowFail: true,
    });
    if (mergeHeadRes.status === 0) {
      const mergeHeadPath = path.resolve(root, mergeHeadRes.stdout.trim());
      if (existsSync(mergeHeadPath)) {
        out('arc: check-caps skipped during merge (MERGE_HEAD present)');
        return 0;
      }
    }

    const diffRes = gitRun(root, ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], {
      encoding: 'buffer',
    });
    const stagedPaths = diffRes.stdout
      .toString('utf8')
      .split('\0')
      .filter((p) => p && STAGED_CAP_RE.test(p) && !p.includes('/old/'));

    let failed = false;
    for (const relPath of stagedPaths) {
      const showRes = gitRun(root, ['show', `:${relPath}`]);
      const headContent = readHeadFile(root, relPath);
      const res = evaluateCap({ relPath, content: showRes.stdout, headContent });
      for (const msg of res.messages) {
        (res.ok ? out : err)(msg);
      }
      if (!res.ok) failed = true;
    }
    return failed ? 1 : 0;
  }

  const targetArc = args[0];
  let arcNames;
  if (targetArc) {
    if (!validateArcName(targetArc, err)) {
      return 1;
    }
    const arcDir = path.join(root, 'shell', 'arcs', targetArc);
    if (!existsSync(arcDir)) {
      err(`arc: shell/arcs/${targetArc} does not exist.`);
      return 1;
    }
    arcNames = [targetArc];
  } else {
    arcNames = listArcDirs(root);
  }

  let failed = false;
  for (const arc of arcNames) {
    for (const fileName of Object.keys(CAPS)) {
      const absPath = path.join(root, 'shell', 'arcs', arc, fileName);
      if (!existsSync(absPath)) continue;
      const relPath = `shell/arcs/${arc}/${fileName}`;
      const content = readFileSync(absPath, 'utf8');
      const headContent = readHeadFile(root, relPath);
      const res = evaluateCap({ relPath, content, headContent });
      for (const msg of res.messages) {
        (res.ok ? out : err)(msg);
      }
      if (!res.ok) failed = true;
    }
  }
  return failed ? 1 : 0;
}

function parseCommitArgs(args) {
  let arc = null;
  let agent = '';
  let dryRun = false;
  let keepLocks = false;
  const messages = [];

  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '-m') {
      messages.push(args[i + 1] ?? '');
      i += 1;
    } else if (a === '--agent') {
      agent = args[i + 1] ?? '';
      i += 1;
    } else if (a === '--dry-run') {
      dryRun = true;
    } else if (a === '--keep-locks') {
      keepLocks = true;
    } else if (!a.startsWith('-') && !arc) {
      arc = a;
    }
  }
  return { arc, messages, agent, dryRun, keepLocks };
}

function gitWithLockRetry(root, args) {
  let r = gitRun(root, args, { allowFail: true });
  if (r.status !== 0 && /index\.lock/i.test(String(r.stderr))) {
    sleepMs(300);
    r = gitRun(root, args, { allowFail: true });
  }
  return r;
}

export function runCommit(args, opts = {}) {
  const root = opts.root ?? repoRoot();
  const { out, err } = makeIo(opts);
  const { arc, messages, agent, dryRun, keepLocks } = parseCommitArgs(args);

  if (!arc || !messages.length || !agent) {
    err(
      'usage: node scripts/arc.mjs commit <arc> -m "<message>" --agent <tool> [--dry-run] [--keep-locks]'
    );
    return 2;
  }
  if (!validateArcName(arc, err)) {
    return 1;
  }

  const info = loadArc(root, arc) ?? loadArchivedArcFallback(root, arc);
  if (!info) {
    err(`arc: shell/arcs/${arc}/ARC.md does not exist.`);
    return 1;
  }

  let formattedMessage;
  try {
    formattedMessage = formatCommitMessage(messages.join('\n\n'), agent);
  } catch (e) {
    err(`arc: ${e.message}`);
    return 2;
  }

  const { locksPath, content: locksMd } = readLocksFile(root);
  const heldLocks = parseLocks(locksMd).filter((l) => l.arc === arc);

  const scopeRepoRels = [
    ...info.params.ownedPaths.map(toRepoRelPath),
    ...heldLocks.map((l) => l.repoRel),
    `shell/arcs/${arc}/`,
    'shell/DECISIONS.md',
    'shell/BACKLOG.md',
    'shell/backlog/',
    'shell/arcs/LOCKS.md',
  ];

  const statusRes = gitRun(root, ['status', '--porcelain', '-uall', '-z'], {
    encoding: 'buffer',
  });
  const dirtyEntries = parsePorcelainZ(statusRes.stdout);

  const inScopeSet = new Set();
  const pathsToAddSet = new Set();
  const outOfScope = [];

  for (const entry of dirtyEntries) {
    const pathsToCheck = entry.origPath ? [entry.path, entry.origPath] : [entry.path];
    const allInScope = pathsToCheck.every((p) => isPathInScope(p, scopeRepoRels));
    if (allInScope) {
      for (const p of pathsToCheck) inScopeSet.add(p);
      const isUnstagedDelete = entry.status[1] === 'D';
      if (isUnstagedDelete || existsSync(path.join(root, entry.path))) {
        pathsToAddSet.add(entry.path);
      }
    } else {
      outOfScope.push(entry.path);
    }
  }

  const MAX_SKIPPED_LINES = 10;
  for (const p of outOfScope.slice(0, MAX_SKIPPED_LINES)) {
    out(`Skipped (outside arc scope): ${p}`);
  }
  if (outOfScope.length > MAX_SKIPPED_LINES) {
    out(`Skipped (outside arc scope): ... and ${outOfScope.length - MAX_SKIPPED_LINES} more.`);
  }

  const inScope = Array.from(inScopeSet);
  const pathsToAdd = Array.from(pathsToAddSet);
  if (!inScope.length) {
    err(`arc: nothing in scope to commit for "${arc}".`);
    return 1;
  }

  if (dryRun) {
    out(`Dry run for ${arc} — would stage (${inScope.length}):`);
    for (const p of inScope) out(`  + ${p}`);
    out(`Message:\n${formattedMessage}`);
    if (!keepLocks && heldLocks.length) {
      out(`Locks to check for release after commit: ${heldLocks.map((l) => l.path).join(', ')}`);
    }
    return 0;
  }

  if (pathsToAdd.length > 0) {
    const addRes = gitWithLockRetry(root, ['add', '--', ...pathsToAdd]);
    if (addRes.status !== 0) {
      err(`arc: git add failed: ${String(addRes.stderr).trim()}`);
      return 1;
    }
  }

  const commitRes = gitWithLockRetry(root, ['commit', '-m', formattedMessage, '--', ...inScope]);
  if (commitRes.status !== 0) {
    err(`arc: git commit failed: ${String(commitRes.stderr || commitRes.stdout).trim()}`);
    return 1;
  }
  out(String(commitRes.stdout).trim());

  if (!keepLocks && heldLocks.length) {
    let nextLocksMd = readFileSync(locksPath, 'utf8');
    const released = [];
    for (const lock of heldLocks) {
      const checkRes = gitRun(root, [
        'status',
        '--porcelain',
        '-uall',
        '--',
        stripTrailingSlash(lock.repoRel),
      ]);
      if (!checkRes.stdout.trim()) {
        const updated = removeLockRow(nextLocksMd, arc, lock.path);
        if (updated !== null) {
          nextLocksMd = updated;
          released.push(lock.path);
        }
      }
    }
    if (released.length) {
      writeFileSync(locksPath, nextLocksMd, 'utf8');
      out(`Released locks: ${released.join(', ')}`);
    }
  }

  return 0;
}

function classifyArchiveTarget(fileName, topic) {
  if (CORE_ARCHIVE_FILES.includes(fileName)) {
    const stem = fileName.slice(0, -'.md'.length);
    return `old/${stem}.${topic}.md`;
  }
  if (ARTIFACT_PREFIXES.some((prefix) => fileName.startsWith(prefix))) {
    return `old/${fileName}`;
  }
  return null;
}

export function runArchive(args, opts = {}) {
  const root = opts.root ?? repoRoot();
  const { out, err } = makeIo(opts);
  const [arc, topic] = args;

  if (!arc || !topic) {
    err('usage: node scripts/arc.mjs archive <arc> <topic>');
    return 2;
  }
  if (!validateArcName(arc, err)) {
    return 1;
  }
  if (!SLUG_RE.test(topic)) {
    err(`arc: invalid topic "${topic}" (must match ${SLUG_RE})`);
    return 1;
  }

  const arcDir = path.join(root, 'shell', 'arcs', arc);
  if (!existsSync(path.join(arcDir, 'ARC.md'))) {
    err(`arc: shell/arcs/${arc}/ARC.md does not exist.`);
    return 1;
  }

  const entries = readdirSync(arcDir, { withFileTypes: true }).filter((d) => d.isFile());
  const moves = [];
  const movedMap = {};
  for (const entry of entries) {
    const destRel = classifyArchiveTarget(entry.name, topic);
    if (!destRel) continue;
    const destAbs = path.join(arcDir, destRel);
    if (existsSync(destAbs)) {
      err(`arc: archive target already exists: shell/arcs/${arc}/${destRel}`);
      return 1;
    }
    moves.push({ fileName: entry.name, destRel, srcAbs: path.join(arcDir, entry.name), destAbs });
    movedMap[entry.name] = destRel;
  }

  if (!moves.length) {
    err(`arc: no live arc files found to archive in shell/arcs/${arc}/`);
    return 1;
  }

  mkdirSync(path.join(arcDir, 'old'), { recursive: true });

  for (const m of moves) {
    const srcRepoRel = `shell/arcs/${arc}/${m.fileName}`;
    const destRepoRel = `shell/arcs/${arc}/${m.destRel}`;
    const tracked = gitRun(root, ['ls-files', '--error-unmatch', '--', srcRepoRel], {
      allowFail: true,
    });
    if (tracked.status === 0) {
      gitRun(root, ['mv', srcRepoRel, destRepoRel]);
    } else {
      renameSync(m.srcAbs, m.destAbs);
    }
  }

  for (const m of moves) {
    if (!m.destRel.endsWith('.md')) continue;
    const original = readFileSync(m.destAbs, 'utf8');
    const rewritten = rewriteMovedMarkdown(original, arc, movedMap);
    if (rewritten !== original) {
      writeFileSync(m.destAbs, rewritten, 'utf8');
    }
  }

  out(`arc: archived ${moves.length} file(s) from shell/arcs/${arc}/ into old/ (topic: ${topic})`);
  return 0;
}

export function main(argv = process.argv.slice(2), opts = {}) {
  const [sub, ...rest] = argv;
  const { out, err } = makeIo(opts);
  if (!sub || sub === '--help' || sub === '-h') {
    out('usage: node scripts/arc.mjs <status|lock|unlock|check-caps|commit|archive> [args]');
    return 0;
  }
  switch (sub) {
    case 'status':
      return runStatus(rest, opts);
    case 'lock':
      return runLock(rest, opts);
    case 'unlock':
      return runUnlock(rest, opts);
    case 'check-caps':
      return runCheckCaps(rest, opts);
    case 'commit':
      return runCommit(rest, opts);
    case 'archive':
      return runArchive(rest, opts);
    default:
      err(`arc: unknown subcommand "${sub}"`);
      return 2;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const code = main();
  process.exit(code);
}
