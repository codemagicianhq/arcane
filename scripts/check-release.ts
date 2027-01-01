/** Build and exercise the release artifact without modifying the source checkout. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { promisify } from "node:util";
import { runtimeLock, verifyTree } from "./release-lock.js";

const run = promisify(execFile);
const json = async (file: string) => JSON.parse(await readFile(file, "utf8"));
const manifest = await json("package.json");
const lock = runtimeLock(manifest, await json("package-lock.json"));
const spec = "arcane-cli@" + manifest.version;
const registry = "https://registry.npmjs.org/";
const npm = process.env.npm_execpath;
assert(npm, "Run through npm run check:release");
const temp = await mkdtemp(join(tmpdir(), "arcane-release-"));

async function command(cwd: string, ...args: string[]) {
  const result = await run(process.execPath, [npm!, ...args], {
    cwd, timeout: 180_000, maxBuffer: 4 * 1024 * 1024,
  });
  return result.stdout;
}

async function pack() {
  const stage = join(temp, "stage");
  await mkdir(stage);
  for (const file of ["dist", "README.md", "LICENSE"]) {
    await cp(file, join(stage, file), { recursive: true });
  }
  // Publishing a tarball outside the checkout cannot infer gitHead.
  const gitHead = (await run("git", ["rev-parse", "HEAD"])).stdout.trim();
  const pkg = { ...manifest, gitHead, files: [...manifest.files, "npm-shrinkwrap.json"] };
  await writeFile(join(stage, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
  await writeFile(join(stage, "npm-shrinkwrap.json"), JSON.stringify(lock, null, 2) + "\n");
  const [packed] = JSON.parse(await command(stage, "pack", "--ignore-scripts", "--json"));
  assert.equal(packed.filename, "arcane-cli-" + manifest.version + ".tgz");
  assert(packed.files.some((file: { path: string }) => file.path === "npm-shrinkwrap.json"));
  return join(stage, packed.filename);
}

async function install(label: string, target: string, endpoint: string, global = false) {
  const dir = join(temp, label);
  await mkdir(dir);
  if (!global) await writeFile(join(dir, "package.json"), '{"private":true}');
  await command(dir, "install", "--ignore-scripts", "--no-fund", "--no-audit", "--fetch-retries=1",
    "--registry=" + endpoint, "--replace-registry-host=never",
    ...(global ? ["--global", "--prefix", dir] : []), target);
  return dir;
}

async function inspect(dir: string, integrity: string, endpoint: string) {
  const prefix = "node_modules/arcane-cli";
  const root = join(dir, prefix);
  const { packages } = await json(join(dir, "package-lock.json"));
  assert.equal(packages[prefix].integrity, integrity);
  assert.equal(packages[prefix].hasShrinkwrap, true, "Registry did not advertise the shrinkwrap");
  assert.deepEqual(await json(join(root, "npm-shrinkwrap.json")), lock);
  const installed = (await json(join(dir, "node_modules/.package-lock.json"))).packages;
  const tree: typeof lock.packages = {};
  for (const path of Object.keys(installed)) {
    if (path === prefix) continue;
    assert(path.startsWith(prefix + "/"), "Unpinned hoisted dependency: " + path);
    const entry = installed[path];
    const actual = await json(join(dir, path, "package.json"));
    assert.equal(actual.version, entry.version);
    assert.equal(actual.name, path.split("node_modules/").pop());
    tree[path.slice(prefix.length + 1)] = entry;
  }
  verifyTree(lock.packages, tree, process.platform, process.arch);
  // Global installs have no consumer lock. Compare the extracted files with
  // the integrity-checked project install, excluding npm's generated shims.
  async function contents(modules: string) {
    const hashes = new Map<string, string>();
    for (const path of await readdir(modules, { recursive: true, withFileTypes: true })) {
      if (path.isDirectory() || path.name === ".package-lock.json" || path.parentPath.endsWith(sep + ".bin")) continue;
      const file = join(path.parentPath, path.name);
      assert(path.isFile(), "Unexpected link: " + path.name);
      hashes.set(file.slice(modules.length), createHash("sha256").update(await readFile(file)).digest("hex"));
    }
    return hashes;
  }
  const globalDir = await install("global", spec, endpoint, true);
  const win = process.platform === "win32";
  const modules = join(globalDir, win ? "" : "lib", "node_modules");
  assert.deepEqual(await contents(modules), await contents(join(dir, "node_modules")));
  const bin = win ? join(globalDir, "spell.cmd") : join(globalDir, "bin/spell");
  const version = win
    ? await run("cmd.exe", ["/d", "/c", ".\\spell.cmd", "--version"], { cwd: globalDir })
    : await run(bin, ["--version"], { cwd: globalDir });
  assert.equal(version.stdout.trim(), manifest.version);
  // A child releases the native DLL before Windows cleanup. Loading the
  // binding does not open the user's keychain.
  await run(process.execPath, ["-e", 'require("@napi-rs/keyring")'], { cwd: root });
  const cli = join(root, "dist/index.js");
  assert.equal((await run(process.execPath, [cli, "--version"], { cwd: dir })).stdout.trim(), manifest.version);
  console.log("Verified " + Object.keys(tree).length + " installed runtime entries on " + process.platform + "/" + process.arch);
}

// A file: installation does not exercise npm's registry shrinkwrap handling.
// Serve only our package locally. Locked dependencies keep their original HTTPS URLs.
async function exerciseRegistry(bytes: Buffer, integrity: string, retain?: string) {
  let advertise = true;
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.url === "/arcane-cli") {
      const dist = { integrity, tarball: endpoint + "/arcane-cli/-/candidate.tgz" };
      const version = { ...manifest, dist, ...(advertise ? { _hasShrinkwrap: true } : {}) };
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ name: manifest.name, "dist-tags": { latest: manifest.version },
        versions: { [manifest.version]: version } }));
    } else if (req.url === "/arcane-cli/-/candidate.tgz") {
      res.end(bytes);
    } else {
      res.writeHead(404).end("{}");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const endpoint = "http://127.0.0.1:" + address.port;
  try {
    const dir = await install("registry", spec, endpoint);
    await inspect(dir, integrity, endpoint);
    if (retain) await cp(dir, retain, { recursive: true, verbatimSymlinks: true, force: false, errorOnExist: true });
    advertise = false;
    // Without the flag npm must request dependency metadata. The fixture has
    // none, so a successful locked install here would invalidate the control.
    await assert.rejects(install("no-flag", spec, endpoint), /E404/);
  } finally {
    server.close();
  }
}

try {
  const [mode, file, retain] = process.argv.slice(2);
  assert(!mode || ((mode === "--save" || mode === "--published") && file));
  const archive = mode === "--published" ? file : await pack();
  const bytes = await readFile(archive);
  const integrity = "sha512-" + createHash("sha512").update(bytes).digest("base64");
  if (mode === "--published") {
    const dir = await install("published", spec, registry);
    await inspect(dir, integrity, registry);
    const audit = JSON.parse(await command(dir, "audit", "signatures", "--registry=" + registry,
      "--json", "--include-attestations"));
    type Verified = { name: string; version: string; attestationBundles: { predicateType: string }[] };
    assert(audit.verified.some((item: Verified) => item.name === manifest.name && item.version === manifest.version &&
      item.attestationBundles.some(bundle => bundle.predicateType.startsWith("https://slsa.dev/provenance/"))),
    "Expected verified provenance for " + spec);
  } else {
    await exerciseRegistry(bytes, integrity, retain);
    if (mode === "--save") {
      await copyFile(archive, file);
    } else {
      // A direct tarball may resolve unreviewed versions. Measure drift in
      // read-only CI only. Never execute a dependency from that installation.
      const direct = await install("direct", archive, registry);
      const { packages } = await json(join(direct, "node_modules/.package-lock.json"));
      assert.equal(packages["node_modules/arcane-cli"].integrity, integrity);
      const paths = Object.keys(packages).filter(path => path !== "node_modules/arcane-cli");
      assert(paths.length);
      const drift = paths.filter(path => !Object.entries(lock.packages).some(([key, pin]) =>
        key.split("node_modules/").pop() === path.split("node_modules/").pop() &&
        pin.version === packages[path].version && pin.integrity === packages[path].integrity));
      console.log("Direct archive dependencies outside reviewed pins: " + drift.length + "/" + paths.length);
    }
  }
} finally {
  await rm(temp, { recursive: true, force: true, maxRetries: 5 });
}
