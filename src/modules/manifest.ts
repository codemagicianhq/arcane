import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { validateRealTargetFile } from "./copier.js";
import type {
  ArcaneManifest,
  ContentSensitivity,
  ExternalProvider,
  IdeaTags,
  InstallScope,
  InstalledComponent,
  Profile,
  PushPolicy,
  TrackingMode,
} from "../types.js";

export class ManifestNotFoundError extends Error {
  constructor(manifestPath: string) {
    super(`Manifest not found at "${manifestPath}". Run "spell init" first.`);
    this.name = "ManifestNotFoundError";
  }
}

export class ManifestCorruptError extends Error {
  constructor(manifestPath: string) {
    super(
      `Manifest at "${manifestPath}" contains invalid JSON. It may be corrupted.`,
    );
    this.name = "ManifestCorruptError";
  }
}

/**
 * Distinct from ManifestCorruptError: the file IS valid JSON, but a field
 * holds a value outside its supported enum (EF-14 point 2 -- "reject
 * unsupported values rather than silently treating them as a provider").
 */
export class ManifestInvalidFieldError extends Error {
  readonly field: string;
  constructor(manifestPath: string, field: string, value: unknown) {
    super(
      `Manifest at "${manifestPath}" has an unsupported value for "${field}": ${JSON.stringify(value)}.`,
    );
    this.name = "ManifestInvalidFieldError";
    this.field = field;
  }
}

const MANIFEST_FILE = ".arcane.json";

const VALID_TRACKING_MODES: TrackingMode[] = ["internal", "external"];
const VALID_EXTERNAL_PROVIDERS: ExternalProvider[] = ["ado", "github", "jira", "other"];
const VALID_CONTENT_SENSITIVITY: ContentSensitivity[] = ["standard", "sensitive"];
const VALID_PUSH_POLICIES: PushPolicy[] = ["open", "guarded", "blocked"];

/** The enum fields' accepted values, for messages that list them (PRD D-02 flags). */
export const MANIFEST_ENUM_VALUES: Readonly<Record<string, readonly string[]>> = {
  tracking_mode: VALID_TRACKING_MODES,
  external_provider: VALID_EXTERNAL_PROVIDERS,
  content_sensitivity: VALID_CONTENT_SENSITIVITY,
  push_policy: VALID_PUSH_POLICIES,
};
const VALID_INSTALL_SCOPES: InstallScope[] = ["repo", "user"];

/**
 * True when a `fanout` key is a home-relative POSIX path that stays inside
 * the home directory: not absolute, not drive-qualified, no backslashes, no
 * `..` segment, one line. `uninstall --user` and `update --user` delete what
 * the record lists (when its hash still matches), so a key must never be
 * able to point that deletion outside the home directory -- the same
 * reasoning `isValidSubjectRoot` applies to a path handed to spells.
 */
export function isValidFanoutPath(file: string): boolean {
  return (
    file.length > 0 &&
    !file.startsWith("/") &&
    !/^[a-zA-Z]:/.test(file) &&
    !file.includes("\\") &&
    !file.split("/").includes("..") &&
    !/[\r\n\0]/.test(file)
  );
}

/**
 * True when a `fanout` value is safe to store: a plain object mapping
 * home-relative paths (see isValidFanoutPath) to hex digests (CS-04). The
 * digest is what `update`/`uninstall --user` compare against before deleting
 * or rewriting a file outside the store, so a malformed entry must be
 * rejected here rather than read as "no record" (which would make the file
 * look unclaimed) or as a matching hash (which would make it look untouched).
 */
export function isValidFanoutRecord(value: unknown): value is Record<string, string> {
  return (
    isRecord(value) &&
    Object.entries(value).every(
      ([file, hash]) =>
        isValidFanoutPath(file) && typeof hash === "string" && /^[0-9a-f]{64}$/.test(hash),
    )
  );
}

/**
 * `subject_root` is a free-form relative path, so it gets shape rules rather
 * than an enum. It is resolved against the repository root and handed to
 * spells, so a value that escapes the repo (absolute, or containing `..`)
 * would point agents at files outside the project entirely. "." is explicitly
 * legal: it means the repository root IS the subject tree (EF-07).
 */
/**
 * True when a subject_root value is safe to store. Exported so the interactive
 * prompt can reject a bad value in place rather than writing it and failing on
 * every subsequent command until the operator hand-edits .arcane.json.
 */
export function isValidSubjectRoot(value: string): boolean {
  const invalid =
    value.trim() === "" ||
    path.isAbsolute(value) ||
    // Windows drive-relative ("C:docs") and UNC-ish values also escape.
    /^[a-zA-Z]:/.test(value) ||
    value.startsWith("\\\\") ||
    value.startsWith("\\") ||
    value.split(/[\\/]/).includes("..") ||
    // A stored subject_root is interpolated into agent prompts downstream, so
    // keep it a single path-shaped token rather than a multi-line payload.
    /[\r\n\0]/.test(value);
  return !invalid;
}

function validateSubjectRoot(value: string, filePath: string): void {
  if (!isValidSubjectRoot(value)) {
    throw new ManifestInvalidFieldError(filePath, "subject_root", value);
  }
}

/**
 * True when a secretsScanExcludePrefixes value is safe to store: an array of
 * non-empty strings. Deliberately looser than `isValidSubjectRoot` -- a scan
 * exclusion is a path *prefix* match, not a path handed to spells, so it has
 * no traversal-escape risk to guard against; it only needs to be a real,
 * matchable string.
 */
export function isValidSecretsScanExcludePrefixes(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((entry) => typeof entry === "string" && entry.length > 0)
  );
}

function validateSecretsScanExcludePrefixes(value: unknown, filePath: string): void {
  if (!isValidSecretsScanExcludePrefixes(value)) {
    throw new ManifestInvalidFieldError(filePath, "secretsScanExcludePrefixes", value);
  }
}

/**
 * True when an `idea_tags` value is safe to store (PRD D-10): a known mode and
 * an array of non-blank strings. Tags are interpolated into IDEAS.md entries,
 * so anything else is rejected rather than guessed at.
 */
export function isValidIdeaTags(value: unknown): value is IdeaTags {
  return (
    isRecord(value) &&
    (value["mode"] === "extend" || value["mode"] === "replace") &&
    Array.isArray(value["tags"]) &&
    value["tags"].every((tag) => typeof tag === "string" && tag.trim() !== "")
  );
}

/**
 * Basenames `todo_done_book` may not name: the TODO book itself (at any
 * depth, so a hub's root prune cannot write into a venture's live book) and
 * the other core records `--prune` reads as outcome evidence.
 */
const TODO_DONE_BOOK_RESERVED = new Set(["todo.md", "ideas.md", "decisions.md", "changelog.md"]);

/**
 * True when a `todo_done_book` value is safe to store (#415): `false` (opt
 * out of the done book), or a relative Markdown file path that stays inside
 * the repository. The path is handed to `spell-todo --prune`, which writes
 * to it, so it gets `subject_root`'s escape rules plus: a `.md` file with a
 * name before the extension, no surrounding whitespace, no `:` (an NTFS
 * alternate data stream), no dot-directory (`.arcane/`, `.git/`, client
 * shim folders), and none of the reserved core-record basenames above.
 */
export function isValidTodoDoneBook(value: unknown): value is string | false {
  if (value === false) return true;
  if (typeof value !== "string" || !isValidSubjectRoot(value)) return false;
  if (value !== value.trim() || value.includes(":")) return false;
  const normalized = path.posix.normalize(value.replace(/\\/g, "/"));
  const segments = normalized.split("/");
  const basename = segments[segments.length - 1] ?? "";
  return (
    /^[^/]+\.md$/i.test(basename) &&
    !/^\.md$/i.test(basename) &&
    !segments.slice(0, -1).some((segment) => segment.startsWith(".") && segment !== ".") &&
    !TODO_DONE_BOOK_RESERVED.has(basename.toLowerCase())
  );
}

function manifestPath(targetDir: string): string {
  return path.join(targetDir, MANIFEST_FILE);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The field validation readManifest applies, exported so values arriving by
 * another route (the init/update flags, PRD D-02) are held to exactly the
 * same contract. Throws ManifestInvalidFieldError.
 */
export function validateManifestFields(manifest: Partial<ArcaneManifest>, filePath: string): void {
  if (manifest.attribution_convention !== undefined) {
    const value: unknown = manifest.attribution_convention;
    const valid = isRecord(value) && value.author === "operator" && isRecord(value.trailers)
      && Object.keys(value).every((key) => key === "author" || key === "trailers")
      && Object.keys(value.trailers).length > 0
      && Object.entries(value.trailers).every(([key, entry]) =>
        /^[A-Za-z0-9-]+$/.test(key) && typeof entry === "string"
        && entry.trim().length > 0 && !/[\r\n]/.test(entry));
    if (!valid) throw new ManifestInvalidFieldError(filePath, "attribution_convention", value);
  }
  if (
    manifest.tracking_mode !== undefined &&
    !VALID_TRACKING_MODES.includes(manifest.tracking_mode)
  ) {
    throw new ManifestInvalidFieldError(filePath, "tracking_mode", manifest.tracking_mode);
  }
  if (
    manifest.external_provider !== undefined &&
    manifest.external_provider !== null &&
    !VALID_EXTERNAL_PROVIDERS.includes(manifest.external_provider)
  ) {
    throw new ManifestInvalidFieldError(filePath, "external_provider", manifest.external_provider);
  }
  if (
    manifest.content_sensitivity !== undefined &&
    !VALID_CONTENT_SENSITIVITY.includes(manifest.content_sensitivity)
  ) {
    throw new ManifestInvalidFieldError(
      filePath,
      "content_sensitivity",
      manifest.content_sensitivity,
    );
  }
  if (
    manifest.push_policy !== undefined &&
    !VALID_PUSH_POLICIES.includes(manifest.push_policy)
  ) {
    throw new ManifestInvalidFieldError(filePath, "push_policy", manifest.push_policy);
  }
  if (manifest.subject_root !== undefined && manifest.subject_root !== null) {
    if (typeof manifest.subject_root !== "string") {
      throw new ManifestInvalidFieldError(filePath, "subject_root", manifest.subject_root);
    }
    validateSubjectRoot(manifest.subject_root, filePath);
  }
  if (manifest.secretsScanExcludePrefixes !== undefined) {
    validateSecretsScanExcludePrefixes(manifest.secretsScanExcludePrefixes, filePath);
  }
  if (manifest.scope !== undefined && !VALID_INSTALL_SCOPES.includes(manifest.scope)) {
    throw new ManifestInvalidFieldError(filePath, "scope", manifest.scope);
  }
  // ARC-045 decision 4 / CS-05. Validated rather than defaulted on a bad
  // value: a typo here would otherwise read as "repo" and silently reinstall
  // spells into a repository that meant to opt out.
  if (manifest.spell_scope !== undefined && !VALID_INSTALL_SCOPES.includes(manifest.spell_scope)) {
    throw new ManifestInvalidFieldError(filePath, "spell_scope", manifest.spell_scope);
  }
  if (manifest.fanout !== undefined && !isValidFanoutRecord(manifest.fanout)) {
    throw new ManifestInvalidFieldError(filePath, "fanout", manifest.fanout);
  }
  // Same shape as `fanout`: relative paths to digests.
  if (manifest.agentFiles !== undefined && !isValidFanoutRecord(manifest.agentFiles)) {
    throw new ManifestInvalidFieldError(filePath, "agentFiles", manifest.agentFiles);
  }
  if (manifest.idea_tags !== undefined && !isValidIdeaTags(manifest.idea_tags)) {
    throw new ManifestInvalidFieldError(filePath, "idea_tags", manifest.idea_tags);
  }
  if (manifest.todo_done_book !== undefined && !isValidTodoDoneBook(manifest.todo_done_book)) {
    throw new ManifestInvalidFieldError(filePath, "todo_done_book", manifest.todo_done_book);
  }
}

/**
 * Reads .arcane.json from targetDir.
 * Throws ManifestNotFoundError if the file is missing.
 * Throws ManifestCorruptError if the file contains invalid JSON.
 * Throws ManifestInvalidFieldError if tracking_mode/external_provider hold
 * an unsupported value.
 */
export async function readManifest(targetDir: string): Promise<ArcaneManifest> {
  const filePath = manifestPath(targetDir);
  let content: string;

  try {
    content = await readFile(filePath, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new ManifestNotFoundError(filePath);
    }
    throw err;
  }

  let manifest: ArcaneManifest;
  try {
    manifest = JSON.parse(content) as ArcaneManifest;
  } catch {
    throw new ManifestCorruptError(filePath);
  }

  validateManifestFields(manifest, filePath);
  return manifest;
}

/** A source-tree marker is valid only when the root install manifest is absent. */
export async function readSelfHostedSourceMarker(targetDir: string): Promise<Record<string, unknown> | null> {
  try {
    const raw = await readFile(path.join(targetDir, "src", "assets", ".arcane.json"), "utf8");
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) && parsed["selfHosted"] === true && parsed["tracking_mode"] === "internal"
      ? parsed
      : null;
  } catch {
    return null;
  }
}

/**
 * Resolves the effective `secretsScanExcludePrefixes` list for a target
 * directory (ARC-037). Self-hosted-aware: falls back to reading
 * src/assets/.arcane.json when there is no root .arcane.json, mirroring
 * doctor.ts's own self-hosted-manifest detection (this repo's own case --
 * it ships no root manifest, only the self-hosted marker file). Shared by
 * the build-time scan (scripts/copy-assets.ts) and `spell doctor --leaks`,
 * so a repository configures its exclusions in exactly one place regardless
 * of which path runs the scan.
 */
export async function resolveSecretsScanExcludePrefixes(targetDir: string): Promise<string[]> {
  try {
    const manifest = await readManifest(targetDir);
    return manifest.secretsScanExcludePrefixes ?? [];
  } catch {
    // No root manifest -- fall through to the self-hosted case below.
  }

  try {
    const raw = await readFile(path.join(targetDir, "src", "assets", ".arcane.json"), "utf-8");
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed) && parsed["selfHosted"] === true && parsed["tracking_mode"] === "internal") {
      const prefixes = parsed["secretsScanExcludePrefixes"];
      if (isValidSecretsScanExcludePrefixes(prefixes)) return prefixes;
    }
  } catch {
    // No self-hosted manifest either -- scan with no exclusions.
  }

  return [];
}

/**
 * Writes the manifest to .arcane.json in targetDir with 2-space indentation,
 * preserving the existing file's line endings and trailing-newline shape.
 *
 * On a `core.autocrlf=true` checkout the working copy is CRLF. Writing LF over
 * it leaves a file git reports as modified with no content change -- and the
 * clean-tree gate in `spell update` then refuses the next run, so Arcane
 * dirties a tree it just demanded be clean. Same class of problem as the
 * line-ending-normalized hashing in copier.ts (1.1.1), solved at the write
 * rather than at the compare.
 *
 * A manifest that does not exist yet keeps today's exact bytes: LF, no
 * trailing newline. The trailing newline is deliberately NOT added
 * unconditionally -- that would dirty every existing consumer's manifest
 * exactly once, reproducing the symptom this fixes.
 */
export async function writeManifest(
  targetDir: string,
  manifest: ArcaneManifest,
  opts: { followLinks?: boolean } = {},
): Promise<void> {
  const filePath = manifestPath(targetDir);

  // A repository's .arcane.json is never written through a link that leaves
  // it; the user tier's store follows its links, as every other store write
  // does (TODO.md, "writers outside `copier.ts` follow a symlink at the file
  // itself").
  if (!opts.followLinks) validateRealTargetFile(targetDir, path.relative(path.resolve(targetDir), filePath));

  // Advisory read: it only tells us how to format bytes we are about to
  // overwrite. Unlike readManifest above, a failure here must never fail a
  // write that would otherwise succeed, so every error degrades to the
  // new-file defaults rather than rethrowing.
  let existing = "";
  try {
    existing = await readFile(filePath, "utf-8");
  } catch {
    existing = "";
  }

  const eol = existing.includes("\r\n") ? "\r\n" : "\n";
  const trailingNewline = /\r?\n$/.test(existing) ? eol : "";
  const body = JSON.stringify(manifest, null, 2).replaceAll("\n", eol);

  await writeFile(filePath, body + trailingNewline, "utf-8");
}

/**
 * Creates a new .arcane.json in targetDir with an empty components array.
 * Returns the created manifest.
 */
export async function createManifest(
  targetDir: string,
  profile: Profile,
  version: string,
): Promise<ArcaneManifest> {
  const manifest: ArcaneManifest = {
    version,
    profile,
    installedAt: new Date().toISOString(),
    components: [],
  };
  await writeManifest(targetDir, manifest);
  return manifest;
}

/**
 * Pure function — returns a new manifest with the component appended.
 * Does not write to disk.
 */
export function addComponent(
  manifest: ArcaneManifest,
  component: InstalledComponent,
): ArcaneManifest {
  return {
    ...manifest,
    components: [...manifest.components, component],
  };
}

/**
 * Pure function — returns a new manifest with the named component removed.
 * Does not write to disk.
 */
export function removeComponent(
  manifest: ArcaneManifest,
  name: string,
): ArcaneManifest {
  return {
    ...manifest,
    components: manifest.components.filter((c) => c.name !== name),
  };
}

/**
 * Returns true if a component with the given name exists in the manifest.
 */
export function hasComponent(manifest: ArcaneManifest, name: string): boolean {
  return manifest.components.some((c) => c.name === name);
}
