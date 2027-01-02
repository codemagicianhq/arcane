import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runtimeLock, verifyTree } from "../scripts/release-lock.js";

const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const manifest = read("package.json");
const source = read("package-lock.json");
const deps = "node_modules/";
const yaml = deps + "yaml";
const keyring = deps + "@napi-rs/keyring";
const windows = keyring + "-win32-x64-msvc";
const nested = deps + "wrap-ansi/node_modules/string-width";

describe("release shrinkwrap", () => {
  it("takes only the reachable runtime graph without rewriting the development lock", () => {
    const before = structuredClone(source);
    const { packages } = runtimeLock(manifest, source);
    expect(source).toEqual(before);
    expect(packages[""]).not.toHaveProperty("devDependencies");
    for (const path of [windows, keyring + "-darwin-arm64", keyring + "-linux-x64-gnu", nested, deps + "jose"]) {
      expect(packages[path]).toEqual(source.packages[path]);
    }
    for (const path of ["typescript", "vitest", "@types/node", "undici-types"]) expect(packages[deps + path]).toBeUndefined();
  });

  it("refuses a stale release identity or dependency list", () => {
    expect(() => runtimeLock({ ...manifest, version: "0.0.0" }, source)).toThrow();
    expect(() => runtimeLock({ ...manifest, dependencies: {} }, source)).toThrow();
  });

  it.each([yaml, nested, windows])("rejects missing or altered runtime entry %s", path => {
    for (const change of [{ version: "0.0.0" }, { resolved: "file:local" }, { integrity: "" }, { dev: true }, null]) {
      const lock = structuredClone(source);
      if (change) Object.assign(lock.packages[path], change);
      else delete lock.packages[path];
      expect(() => runtimeLock(manifest, lock)).toThrow();
    }
  });

  it("checks installed platform packages, integrity and unexpected dependencies", () => {
    const { packages } = runtimeLock(manifest, source);
    const installed = Object.fromEntries(Object.entries(packages)
      .filter(([key, item]) => key && (!item.os || key === windows)));
    const verify = () => verifyTree(packages, installed, "win32", "x64");
    verify();
    delete installed[windows];
    expect(verify).toThrow();
    installed[windows] = packages[windows];
    installed[yaml] = { ...packages[yaml], integrity: packages[nested].integrity };
    expect(verify).toThrow();
    installed[yaml] = packages[yaml];
    installed[deps + "unreviewed"] = packages[yaml];
    expect(verify).toThrow();
  });
});
