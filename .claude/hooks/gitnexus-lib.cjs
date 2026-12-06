/**
 * What the GitNexus hooks in this directory share: where the graph for a
 * checkout lives, which index a tool call addresses, and whether that index
 * holds the code in front of it. Each fact is worked out here once, so the
 * hooks cannot drift apart on it.
 *
 * There are two kinds of index in this repository:
 *   - the SHARED one in the main checkout, registered under .gitnexusrc's name,
 *     which every session's graph tools answer from by default;
 *   - a worktree's OWN one, which exists only after `npm run gitnexus:index`
 *     was run in that worktree, registered under the name scripts/gitnexus.sh
 *     gives it. Only an index of the worktree itself can see what its branch
 *     added or moved.
 *
 * Taken unchanged from Butler SOS Plus, which has it unchanged from network.qs
 * and textview.qs.
 *
 * Nothing here writes, and nothing here throws past its caller: every helper
 * answers null or an empty result when git, a file or the CLI is not there.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

// scripts/gitnexus.sh owns the registry-name rule; this is how the hooks reach it.
const RUNNER = path.join(__dirname, '..', '..', 'scripts', 'gitnexus.sh');

function readInput() {
    try {
        return JSON.parse(fs.readFileSync(0, 'utf8'));
    } catch {
        return {};
    }
}

function git(args, cwd, timeout = 2000) {
    const r = spawnSync('git', args, {
        encoding: 'utf8',
        timeout,
        cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
    });
    if (r.error || r.status !== 0) return null;
    return (r.stdout || '').trim();
}

function readMeta(root) {
    try {
        return JSON.parse(fs.readFileSync(path.join(root, '.gitnexus', 'meta.json'), 'utf8'));
    } catch {
        return null;
    }
}

/**
 * Where the graph for `cwd` lives, or null outside a GitNexus-indexed repo.
 *
 * The main checkout is found through the COMMON git dir, so a linked worktree
 * under .claude/worktrees/ — which shares it — finds the shared index instead
 * of concluding there is none. `own` is whether the worktree has an index of
 * its own. The alias, and the fact that this repo is indexed at all, come from
 * the committed .gitnexusrc — the same file `gitnexus analyze` reads.
 */
function locate(cwd) {
    const repoRoot = git(['rev-parse', '--show-toplevel'], cwd);
    if (!repoRoot) return null;
    let alias;
    try {
        alias = JSON.parse(fs.readFileSync(path.join(repoRoot, '.gitnexusrc'), 'utf8')).name;
    } catch {
        return null;
    }
    if (!alias) return null;
    const gitDir = git(['rev-parse', '--path-format=absolute', '--git-dir'], cwd);
    const commonDir = git(['rev-parse', '--path-format=absolute', '--git-common-dir'], cwd);
    if (!gitDir || !commonDir) return null;
    const linked = gitDir !== commonDir;
    return {
        repoRoot,
        mainRoot: path.dirname(commonDir),
        linked,
        alias,
        own: linked && fs.existsSync(path.join(repoRoot, '.gitnexus', 'meta.json')),
    };
}

/**
 * The index a hook should consult for this checkout: the worktree's own when
 * it has one, since only that one describes its branch; otherwise the shared
 * one. `repo` is what `gitnexus <tool> -r` takes — the alias for the shared
 * index, and the worktree's path for its own: the CLI resolves a registered
 * path exactly, which keeps the naming rule in scripts/gitnexus.sh alone.
 */
function consulted(loc) {
    return loc.own
        ? { root: loc.repoRoot, repo: loc.repoRoot, own: true }
        : { root: loc.mainRoot, repo: loc.alias, own: false };
}

/** The name scripts/gitnexus.sh registers the checkout at `root` under. */
function registryName(root) {
    const r = spawnSync('sh', [RUNNER, 'name'], {
        encoding: 'utf8',
        timeout: 3000,
        cwd: root,
        stdio: ['pipe', 'pipe', 'pipe'],
    });
    if (r.error || r.status !== 0) return null;
    return (r.stdout || '').trim() || null;
}

/**
 * Which of this repository's indexes a tool call's `repo` argument addresses:
 * { root, shared }, or null when it names something else — another repository
 * or another worktree, which is not this hook's to judge — or nothing, which
 * GitNexus rejects by itself whenever more than one repository is registered.
 */
function addressedIndex(repoArg, loc, nameOf = registryName) {
    if (typeof repoArg !== 'string' || !repoArg) return null;
    // git prints forward slashes on Windows too, so compare resolved forms.
    const isPath = (dir) => path.isAbsolute(repoArg) && path.resolve(repoArg) === path.resolve(dir);
    if (repoArg === loc.alias || isPath(loc.mainRoot)) return { root: loc.mainRoot, shared: true };
    if (!loc.linked) return null;
    if (isPath(loc.repoRoot)) return { root: loc.repoRoot, shared: false };
    if (repoArg.startsWith(`${loc.alias}--`) && repoArg === nameOf(loc.repoRoot))
        return { root: loc.repoRoot, shared: false };
    return null;
}

function sha256File(file) {
    try {
        return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    } catch {
        return null;
    }
}

/**
 * Which changed files an index does not hold as they are now. `fileHashes` is
 * the SHA-256 of every file's bytes as GitNexus indexed them (meta.json);
 * `changed` is [{ path, hash }] with hash null for a deleted file.
 *
 *   differ — indexed, but with other content than the file has now
 *   absent — not indexed at all, though the index holds files of its kind
 *
 * A deleted file is neither: detect_changes places hunks by their new line
 * numbers, and a deletion has none. A file of a kind the index holds none of
 * (an image, say) is not counted as absent, because GitNexus would not have
 * indexed it anyway.
 *
 * Nor is a file GitNexus leaves out by its own rules, which no re-index would
 * ever add: anything under a dot-folder or named with a leading dot
 * (`.github/`, `.claude/settings.json`, `.pre-commit-config.yaml`), and the
 * `__tests__` and `fixtures` directories. Counting those as absent made the
 * warning fire against an index exactly at HEAD, and stay after every
 * re-index. `existedAtIndex(file)` catches whatever else GitNexus leaves out:
 * a file that was already there at the indexed commit, yet is not in the
 * index, was left out on purpose rather than added since.
 */
const NEVER_INDEXED = /(^|\/)(\.[^/]+|__tests__|fixtures)(\/|$)/;

function unindexedChanges(fileHashes, changed, existedAtIndex = () => false) {
    const hashes = fileHashes || {};
    const kinds = new Set(
        Object.keys(hashes)
            .map((p) => path.extname(p))
            .filter(Boolean)
    );
    const differ = [];
    const absent = [];
    for (const { path: file, hash } of changed) {
        if (!hash) continue;
        if (Object.prototype.hasOwnProperty.call(hashes, file)) {
            if (hashes[file] !== hash) differ.push(file);
        } else if (
            kinds.has(path.extname(file)) &&
            !NEVER_INDEXED.test(file) &&
            !existedAtIndex(file)
        ) {
            absent.push(file);
        }
    }
    return { differ, absent };
}

/** Say something once per session per key. Returns false when already said. */
function claimOnce(sessionId, key) {
    try {
        const dir = path.join(os.tmpdir(), 'gitnexus-hooks', sessionId || 'nosession');
        fs.mkdirSync(dir, { recursive: true });
        const marker = path.join(dir, crypto.createHash('sha1').update(key).digest('hex'));
        // wx fails if it exists, which makes claiming atomic.
        fs.writeFileSync(marker, '', { flag: 'wx' });
        return true;
    } catch {
        return false;
    }
}

function emit(hookEventName, additionalContext) {
    process.stdout.write(
        JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext } })
    );
}

const short = (sha) => String(sha || '').slice(0, 7);

module.exports = {
    readInput,
    git,
    readMeta,
    locate,
    consulted,
    registryName,
    addressedIndex,
    sha256File,
    unindexedChanges,
    claimOnce,
    emit,
    short,
};
