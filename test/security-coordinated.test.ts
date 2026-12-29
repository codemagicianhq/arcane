import { VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { mkdir, writeFile, readFile, readdir, stat, unlink, rmdir, rename } from "node:fs/promises";
import { join, resolve } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { createFixtureDir, removeFixtureDir, runGit, fixtureGitEnv } from "./helpers/git-fixture.js";

const cli = resolve("dist/index.js");
const sha = (bytes: string) => createHash("sha256").update(bytes).digest("hex");
const supported = process.platform !== "win32" && Number(process.versions.node.split(".")[0]) >= 24;
describe.skipIf(!supported)("coordinated weekly scans", () => {
  let dir: string, feed: string, pin: string, url: string;
  const pair = generateKeyPairSync("ed25519");
  const reader = randomBytes(32).toString("hex"), writer = randomBytes(32).toString("hex");
  const children = new Set<ChildProcess>();
  const run = (home: string, mode: string, extra: NodeJS.ProcessEnv = {}) => {
    const child = spawn(process.execPath, [cli, "security", "check", mode], { cwd: join(dir, home, "repo"),
      env: { ...fixtureGitEnv(), HOME: join(dir, home), ARCANE_SECURITY_STORE: join(dir, home, "private"),
        ARCANE_SECURITY_FEED: feed, ARCANE_SECURITY_FEED_SHA256: pin,
        ARCANE_SECURITY_RECOVERY: join(dir, mode === "daily" ? "reader" : "producer"), ...extra } });
    children.add(child);
    let output = "";
    child.stdout.on("data", chunk => output += chunk);
    child.stderr.on("data", chunk => output += chunk);
    const done = once(child, "close").then(([code]) => { children.delete(child); return { code, output }; });
    return { child, done };
  };
  beforeEach(async () => {
    dir = await createFixtureDir("coordinated");
    for (const name of ["a", "b"]) {
      const root = join(dir, name, "repo");
      await mkdir(root, { recursive: true });
      runGit(root, ["init", "-b", "main"]);
      const tree = runGit(root, ["write-tree"]);
      const commit = runGit(root, ["-c","user.name=Fixture","-c","user.email=test@example.invalid","commit-tree",tree,"-m","sample"],
        { authorDate: "2026-01-01T12:00:00Z", committerDate: "2026-01-01T12:00:00Z" });
      runGit(root, ["update-ref","refs/heads/main",commit]);
      await writeFile(join(root, "package.json"), "{}");
      await writeFile(join(root, "package-lock.json"), JSON.stringify({lockfileVersion: 3, packages: {"": {}}}));
    }
    feed = join(dir, "feed");
    const data = JSON.stringify({generated_at: new Date().toISOString(), packages: {}});
    pin = sha(data);
    await writeFile(feed, data);
    await mkdir(join(dir,"authority"), { mode: 0o700 });
    const pub = pair.publicKey.export({type:"spki",format:"pem"});
    const common = { repository: "fixture", branch: "main", publicKey: pub, reader };
    await writeFile(join(dir,"server"), JSON.stringify({ ...common, writer, database: join(dir,"authority","db"), port: 0 }), {mode:0o600});
    const server = spawn(process.execPath, [cli,"security","coordinator"], {cwd: join(dir,"a","repo"), env:{...fixtureGitEnv(), HOME:dir, ARCANE_SECURITY_RECOVERY:join(dir,"server")}});
    children.add(server);
    url = await Promise.race([once(server.stdout, "data").then(([b])=>String(b).trim()), once(server,"exit").then(()=> "failed")]);
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:/);
    await writeFile(join(dir,"reader"), JSON.stringify({ ...common, url }), {mode:0o600});
    await writeFile(join(dir,"producer"), JSON.stringify({ ...common, url, writer, privateKey: pair.privateKey.export({type:"pkcs8",format:"pem"}) }), {mode:0o600});
  });
  afterEach(async () => {
    for (const child of children) if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL"); await once(child,"close");
    }
    children.clear();
    await removeFixtureDir(dir);
  });
  // Relay one request, then hold its response. The coordinator has committed
  // the transaction, while the child cannot start the next step yet.
  async function pauseAt(operation: string) {
    let release!: () => void, notify!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const reached = new Promise<void>(resolve => { notify = resolve; });
    const relay = createServer((req, res) => {
      void (async () => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const body = Buffer.concat(chunks).toString();
        const reply = await fetch(url, { method: "POST", body,
          headers: { "content-type": "application/json", authorization: req.headers.authorization! } });
        const data = await reply.text();
        if (JSON.parse(body).operation === operation) { notify(); await held; }
        res.writeHead(reply.status).end(data);
      })().catch(() => res.destroy());
    });
    relay.listen(0, "127.0.0.1");
    await once(relay, "listening");
    const address = relay.address();
    if (!address || typeof address === "string") throw new Error("No test relay");
    const config = JSON.parse(await readFile(join(dir,"producer"), "utf8"));
    const path = join(dir,"paused");
    await writeFile(path, JSON.stringify({ ...config, url: "http://127.0.0.1:" + address.port }), {mode:0o600});
    const older = run("a","weekly",{ARCANE_SECURITY_RECOVERY:path});
    await Promise.race([reached,older.done.then(result => { throw new Error(result.output); })]);
    return { older, release, close: () => { release(); relay.close(); relay.closeAllConnections(); } };
  }
  const pending = async () => {
    const cache = join(dir,"a",".cache","arcane","security");
    const name = (await readdir(cache)).find(name => name.endsWith(".weekly-pending"))!;
    return readdir(join(cache,name));
  };
  it.each(["begin","publish"])("replays after a process dies just after %s", async operation => {
    const paused = await pauseAt(operation);
    try {
      paused.older.child.kill("SIGKILL");
      await paused.older.done;
      expect(await pending()).toHaveLength(1);
      if (operation === "begin") {
        expect((await run("b","daily").done).output).toContain("incomplete");
        expect((await run("b","weekly").done).output).toContain("Security: checked");
      }
      expect((await run("a","daily").done).output).toContain("Security: checked");
      expect(await pending()).toHaveLength(0);
      expect((await run("a","daily").done).code).toBe(0);
    } finally { paused.close(); }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("registers a refused local weekly without superseding the holder", async () => {
    const paused = await pauseAt("begin");
    try {
      const refused = await run("a","weekly").done;
      expect(refused.output).toContain("locked");
      expect(refused.output).not.toContain("removing");
      paused.release();
      expect((await paused.older.done).output).toContain("Security: incomplete");
      expect(await pending()).toHaveLength(1);
      expect((await run("b","daily").done).output).toContain("Security: incomplete");
      expect((await run("b","weekly").done).code).toBe(0);
      expect((await run("a","daily").done).code).toBe(0);
      expect(await pending()).toHaveLength(0);
    } finally { paused.close(); }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("rejects a paused producer after takeover and never drops the newer findings", async () => {
    for (const name of ["a","b"]) await writeFile(join(dir,name,"repo","issue.js"),"eval(input)");
    const paused = await pauseAt("begin");
    try {
      const winner = await run("b","weekly").done;
      expect(winner.output).toContain("Security: findings");
      paused.release();
      expect((await paused.older.done).output).toContain("Security check failed");
      expect(await pending()).toHaveLength(1);
      const recovered = await run("a","daily").done;
      expect(recovered.output).toContain("last weekly: 0 advisories, 1 code flags");
      expect(recovered.code).toBe(1);
      expect(await pending()).toHaveLength(0);
    } finally { paused.close(); }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("keeps a changed request pending and restores matching evidence after a different scan", async () => {
    const paused = await pauseAt("publish");
    try {
      paused.older.child.kill("SIGKILL");
      await paused.older.done;
      await writeFile(join(dir,"b","repo","new.js"),"eval(input)");
      expect((await run("b","weekly").done).output).toContain("Security: findings");
      const file = join(dir,"a","repo","new.js");
      await writeFile(file,"eval(input)");
      expect((await run("a","daily").done).code).toBe(1);
      expect(await pending()).toHaveLength(1);
      await unlink(file);
      expect((await run("a","daily").done).code).toBe(0);
      expect(await pending()).toHaveLength(0);
      expect((await stat(join(dir,"authority","db"))).mode & 0o077).toBe(0);
    } finally { paused.close(); }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("keeps partial observations when a file cannot be captured", async () => {
    await writeFile(join(dir,"a","repo","issue.js"),"eval(input)");
    await writeFile(join(dir,"a","repo","big"),Buffer.alloc(5000001));
    const result = await run("a","weekly").done;
    expect(result.output).toContain("retained partial weekly observations: 0 advisories, 1 code flags");
    expect(result.code).toBe(1);
    const other = await run("b","daily").done;
    expect(other.output).toContain("retained partial weekly observations: 0 advisories, 1 code flags");
    expect(other.output).not.toContain("issue.js");
    expect(other.code).toBe(1);
    expect(await pending()).toHaveLength(1);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("retains a local request through receipt write failure, corruption and coordinator restart", async () => {
    const { coordinator, recoveryConfig, openDatabase } = await import("../src/modules/security-coordinator.js");
    const { checkSecurity } = await import("../src/modules/security-check.js");
    const { readSecurity } = await import("../src/modules/security.js");
    const home = join(dir,"a"), root = join(home,"repo"), store = join(home,"private");
    const blocked = join(store,"weekly-receipt.json");
    await mkdir(store,{mode:0o700});
    await mkdir(blocked);
    const options = {home,store,feed,feedDigest:pin,recovery:join(dir,"producer")};
    await expect(checkSecurity(root,"weekly",options)).rejects.toThrow();
    expect(await pending()).toHaveLength(1);
    expect((await readSecurity(root,home)).status).toBe("failed");
    await rmdir(blocked);
    const [old] = children;
    old.kill("SIGKILL");
    await once(old,"close");
    await expect(checkSecurity(root,"daily",options)).rejects.toThrow();
    expect(await pending()).toHaveLength(1);
    const config = await recoveryConfig(join(dir,"server"),root);
    const db = openDatabase(config.database!);
    const saved = db.prepare("SELECT result FROM results").get()!.result;
    const corrupted = JSON.parse(String(saved));
    corrupted.baseline = "[] ";
    db.prepare("UPDATE results SET result=?").run(JSON.stringify(corrupted));
    db.close();
    const server = coordinator(config);
    server.listen(Number(new URL(url).port),"127.0.0.1");
    await once(server,"listening");
    try {
      await expect(checkSecurity(root,"daily",options)).rejects.toThrow();
      expect(await pending()).toHaveLength(1);
      const restore = openDatabase(config.database!);
      restore.prepare("UPDATE results SET result=?").run(saved);
      restore.close();
      expect((await checkSecurity(root,"daily",options)).summary.status).toBe("checked");
      expect(await pending()).toHaveLength(0);
      expect((await checkSecurity(root,"weekly",options)).summary.status).toBe("checked");
    } finally {
      server.close();
      server.closeAllConnections();
      await once(server,"close");
    }
    // Opening a cached summary remains independent of service availability.
    expect((await readSecurity(root,home)).status).toBe("checked");
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("keeps partial reports, rejects reader writes and verifies a rotated daily result at the service boundary", async () => {
    const { coordinator, recoveryConfig, requestRecovery } = await import("../src/modules/security-coordinator.js");
    const { checkSecurity } = await import("../src/modules/security-check.js");
    const home = join(dir,"a"), root = join(home,"repo"), store = join(home,"private");
    const recovery = join(dir,"producer");
    const service = await recoveryConfig(join(dir,"server"),root);
    const server = coordinator({...service, database:join(dir,"authority","other")});
    server.listen(0,"127.0.0.1");
    await once(server,"listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing address");
      const config = {...await recoveryConfig(recovery,root), url:"http://127.0.0.1:" + address.port};
      await writeFile(recovery, JSON.stringify(config));
      const options = () => ({home,store,feed,feedDigest:pin,recovery});
      const check = (mode: "daily" | "weekly") => checkSecurity(root,mode,options());
      const request = {operation:"status" as const, binding:sha("sample")};
      for (const url of ["http://example.invalid","https://user:pass@example.invalid","https://example.invalid/?x"]) {
        await expect(requestRecovery({...config,url},request)).rejects.toThrow("Invalid recovery state");
      }
      await expect(requestRecovery({...config,reader:"0".repeat(64)},request)).rejects.toThrow();
      await expect(requestRecovery({...config,writer:config.reader},{...request,operation:"register"})).rejects.toThrow();
      await expect(requestRecovery(config,{...request,operation:"register",id:"bad"})).rejects.toThrow();
      expect((await check("daily")).summary.status).toBe("incomplete");
      await writeFile(join(root,"issue.js"),"eval(input)");
      const scratch = join(store,".recovery-scratch");
      await mkdir(scratch,{mode:0o700});
      await mkdir(join(scratch,"arcane-security-snapshot-ABC123"));
      await mkdir(join(scratch,"keep"));
      expect((await check("weekly")).summary.status).toBe("findings");
      expect(await readdir(scratch)).toEqual(["keep"]);
      const rotated = (await readFile(feed,"utf8"))+" ";
      await writeFile(feed,rotated);
      pin=sha(rotated);
      expect((await check("daily")).summary.weekly_findings?.code).toBe(1);
      const unsafe = join(root,"oversized");
      await writeFile(unsafe,Buffer.alloc(5000001));
      expect((await check("weekly")).summary.partial_weekly_observations?.code).toBe(1);
      await unlink(unsafe);
      expect((await check("daily")).summary.weekly_pending).toBe(true);
      const markerDir = join(home,".cache","arcane","security");
      const markers = (await readdir(markerDir)).find(name=>name.endsWith(".weekly-pending"))!;
      await writeFile(join(markerDir,markers,"legacy"),"");
      expect((await check("weekly")).summary.weekly_pending).toBe(true);
      expect(await readdir(join(markerDir,markers))).toContain("legacy");
    } finally {
      server.close();
      server.closeAllConnections();
      await once(server,"close");
    }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("refuses weekly scans from a reader and keeps that request across a scope change", async () => {
    const { checkSecurity } = await import("../src/modules/security-check.js");
    const home = join(dir,"a"), root = join(home,"repo"), store = join(home,"private");
    const check = (mode:"daily"|"weekly",role:string) => checkSecurity(root,mode,{
      home,store,feed,feedDigest:pin,recovery:join(dir,role),
    });
    await expect(check("weekly","reader")).rejects.toThrow("Weekly producer not configured");
    const changed = join(root,"changed.txt");
    await writeFile(changed,"different");
    expect((await check("daily","reader")).summary.weekly_pending).toBe(true);
    await unlink(changed);
    expect((await check("weekly","producer")).summary.status).toBe("checked");
    expect(await pending()).toHaveLength(0);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("never clears an unrecorded failure using an earlier signed result", async () => {
    const { checkSecurity } = await import("../src/modules/security-check.js");
    const { location, refreshInventory } = await import("../src/modules/security.js");
    const home = join(dir,"a"), root = join(home,"repo"), store = join(home,"private");
    const markers = location(root, home).file + ".weekly-pending";
    const check = (mode: "daily" | "weekly") => checkSecurity(root,mode,{
      home,store,feed,feedDigest:pin,recovery:join(dir,"producer"),
    });
    expect((await check("weekly")).summary.status).toBe("checked");
    for (const path of [markers,store]) {
      await rename(path,path+".old");
      await writeFile(path,"unavailable");
    }
    await expect(check("weekly")).rejects.toThrow();
    for (const path of [markers,store]) {
      await unlink(path);
      await rename(path+".old",path);
    }
    await refreshInventory(root,home);
    expect((await check("daily")).summary.weekly_pending).toBe(true);
    expect((await check("weekly")).summary.weekly_pending).toBe(true);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("accepts a detached hosted checkout only with the exact trusted branch and commit", async () => {
    const repo = join(dir, "a", "repo");
    const revision = runGit(repo, ["rev-parse", "HEAD"]);
    runGit(repo, ["checkout", "--detach", revision]);
    const ci = { ARCANE_SECURITY_CI_REF: "refs/heads/main", ARCANE_SECURITY_CI_REVISION: revision };
    expect((await run("a","weekly", ci).done).code).toBe(0);
    expect((await run("b","daily").done).code).toBe(0);
    for (const extra of [{}, { ...ci, ARCANE_SECURITY_CI_REF:"refs/heads/other" },{ ...ci, ARCANE_SECURITY_CI_REVISION:"0".repeat(40) }]) {
      expect((await run("a","daily", extra).done).code).toBe(1);
    }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("cannot authorize a changed producer or submit a mutation with reader credentials", async () => {
    const request = {operation:"register", id:"01234567-89ab-4cde-8f01-23456789abcd", binding: "f".repeat(64)};
    const send = (key: string) => fetch(url, {method:"POST",headers:{"content-type":"application/json", authorization:"Bearer "+key},body:JSON.stringify(request)});
    const anonymous = await fetch(url, {method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({operation:"status",binding:request.binding})});
    expect(anonymous.ok).toBe(false);
    expect(await anonymous.text()).toBe("");
    expect(anonymous.headers.has("access-control-allow-origin")).toBe(false);
    expect((await send(reader)).ok).toBe(false);
    expect((await send("bad")).ok).toBe(false);
    expect((await run("b","weekly").done).code).toBe(0);
    const config = JSON.parse(await readFile(join(dir,"reader"),"utf8"));
    config.publicKey = generateKeyPairSync("ed25519").publicKey.export({type:"spki",format:"pem"});
    await writeFile(join(dir,"reader"), JSON.stringify(config));
    const failed = await run("a","daily").done;
    expect(failed.code).toBe(1);
    expect(failed.output).not.toContain("Security: checked");
    expect(failed.output).not.toContain(reader);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("leaves late matching requests pending until a subsequent scan", async () => {
    const paused = await pauseAt("begin");
    try {
      const { openDatabase } = await import("../src/modules/security-coordinator.js");
      const db = openDatabase(join(dir,"authority","db"));
      const binding = db.prepare("SELECT binding FROM attempts").get()!.binding;
      db.close();
      const request = {operation:"register", id:"01234567-89ab-4cde-8f01-23456789abcd", binding};
      const sent = await fetch(url, {method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+writer},body:JSON.stringify(request)});
      expect(sent.ok).toBe(true);
      paused.release();
      expect((await paused.older.done).output).toContain("Security: incomplete");
      expect((await run("b","daily").done).code).toBe(1);
      expect((await run("b","weekly").done).code).toBe(0);
      expect((await run("a","daily").done).code).toBe(0);
    } finally { paused.close(); }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("carries weekly coverage through feed rotation but never clears a pending request on that basis", async () => {
    expect((await run("b","weekly").done).code).toBe(0);
    const rotate = async () => {
      const bytes = JSON.stringify({generated_at: new Date().toISOString(), packages: {}}) + " ";
      await writeFile(feed,bytes);
      pin = sha(bytes);
    };
    await rotate();
    expect((await run("a","daily").done).code).toBe(0);
    const paused = await pauseAt("begin");
    try {
      paused.older.child.kill("SIGKILL");
      await paused.older.done;
      await rotate();
      expect((await run("b","daily").done).code).toBe(1);
      expect((await run("a","daily").done).code).toBe(1);
      expect(await pending()).toHaveLength(1);
    } finally { paused.close(); }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("recovers between independent checkouts and keeps a finding visible", async () => {
    for (const name of ["a","b"]) await writeFile(join(dir,name,"repo","issue.js"),"eval(input)");
    const first = await run("a","weekly").done;
    expect(first.output).toContain("Security: findings");
    const daily = await run("b","daily").done;
    expect(daily.output).toContain("last weekly: 0 advisories, 1 code flags");
    expect(daily.code).toBe(1);
    expect(daily.output).not.toContain("issue.js");
  }, VERY_HEAVY_TEST_TIMEOUT);
});
