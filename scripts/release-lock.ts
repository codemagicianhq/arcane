// The package we ship has a different root from the development checkout.
// Follow lockfile edges, including native variants unavailable on the build machine.
import assert from "node:assert/strict";
import semver from "semver";

type Dependencies = Record<string, string>;
interface Entry {
  version: string;
  resolved?: string;
  integrity?: string;
  dev?: boolean;
  dependencies?: Dependencies;
  optionalDependencies?: Dependencies;
  peerDependencies?: Dependencies;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  os?: string[];
  cpu?: string[];
}
type Packages = Record<string, Entry>;
interface Manifest extends Entry { name: string; devDependencies?: Dependencies }
interface Lock { name: string; version: string; lockfileVersion: number; packages: Packages }

export function runtimeLock(manifest: Manifest, lock: Lock): Lock {
  assert.equal(lock.lockfileVersion, 3);
  const root = lock.packages[""] as Manifest;
  for (const key of ["name", "version", "dependencies", "optionalDependencies", "peerDependencies"] as const) {
    assert.deepEqual(root[key], manifest[key], "Stale lock root: " + key);
  }
  assert.equal(lock.name, manifest.name);
  assert.equal(lock.version, manifest.version);
  const releaseRoot = { ...root };
  delete releaseRoot.devDependencies;
  const packages: Packages = { "": releaseRoot };

  function visit(parent: string, entry: Entry) {
    const requiredPeers = Object.entries(entry.peerDependencies ?? {})
      .filter(([name]) => !entry.peerDependenciesMeta?.[name]?.optional);
    const edges = { ...Object.fromEntries(requiredPeers), ...entry.dependencies, ...entry.optionalDependencies };
    for (const [name, range] of Object.entries(edges)) {
      // Search nested packages before hoisted ones, using POSIX lock keys on every OS.
      let prefix = parent;
      while (prefix && !lock.packages[prefix + "/node_modules/" + name]) {
        prefix = prefix.slice(0, Math.max(0, prefix.lastIndexOf("/node_modules/")));
      }
      const path = (prefix ? prefix + "/" : "") + "node_modules/" + name;
      const item = lock.packages[path];
      assert(item && !item.dev && semver.satisfies(item.version, range), "Missing or incompatible pin: " + path);
      if (packages[path]) continue;
      assert.match(name, /^(?:@[\w.-]+\/)?[\w-][\w.-]*$/);
      assert.equal(item.resolved, "https://registry.npmjs.org/" + name + "/-/" + name.split("/").pop() + "-" + item.version + ".tgz");
      assert.match(item.integrity ?? "", /^sha512-[A-Za-z0-9+/]{86}==$/, "Missing SHA-512: " + path);
      packages[path] = item;
      visit(path, item);
    }
  }
  visit("", releaseRoot);
  return { name: lock.name, version: lock.version, lockfileVersion: 3, packages };
}

// npm may install additional reviewed variants. It must install the host's own
// variant and must never substitute a version, source or integrity.
export function verifyTree(expected: Packages, actual: Packages, os: string, cpu: string) {
  for (const [path, entry] of Object.entries(expected)) {
    if (!path || (entry.os && !entry.os.includes(os)) || (entry.cpu && !entry.cpu.includes(cpu))) continue;
    assert(actual[path], "Missing runtime package: " + path);
  }
  for (const [path, entry] of Object.entries(actual)) {
    assert(path && expected[path], "Unexpected runtime package: " + path);
    for (const key of ["version", "integrity", "resolved"] as const) {
      assert.equal(entry[key], expected[path][key], "Different " + key + ": " + path);
    }
  }
}
