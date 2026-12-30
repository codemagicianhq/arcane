import { VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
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
    const child = spawn(process.execPath, [cli, "security", ...(mode === "standby" ? [mode] : ["check", mode])], { cwd: join(dir, home, "repo"),
      env: { ...fixtureGitEnv(), HOME: join(dir, home), ARCANE_SECURITY_STORE: join(dir, home, "private"),
        ARCANE_SECURITY_FEED: feed, ARCANE_SECURITY_FEED_SHA256: pin,
        ARCANE_SECURITY_RECOVERY: join(dir, mode === "daily" ? "reader" : "producer"), ...extra } });
    children.add(child);
    let output = "";
    child.stdout.on("data", chunk => output += chunk);
    child.stderr.on("data", chunk => output += chunk);
    const done = once(child, "close").then(([code]) => { children.delete(child); return { code, output }; });
    return { child, done, output: () => output };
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
    await writeFile(join(dir,"server"), JSON.stringify({ ...common, writer,
      takeover: { heartbeatSeconds: 1, silenceSeconds: 3 }, database: join(dir,"authority","db"), port: 0 }), {mode:0o600});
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
  it("automatic standby replaces a killed scanner without a second weekly invocation", async () => {
    for (const name of ["a","b"]) await writeFile(join(dir,name,"repo","issue.js"),"eval(input)");
    const mismatch = join(dir,"b","repo","different.txt");
    await writeFile(mismatch, "changed");
    const standby = run("b","standby");
    const eventually = { timeout: 12000, interval: 100 };
    await expect.poll(standby.output, eventually).toContain("Standby waiting");
    const paused = await pauseAt("begin");
    try {
      paused.older.child.kill("SIGKILL");
      await paused.older.done;
      await expect.poll(standby.output, eventually).toContain("inputs do not match");
      expect(await pending()).toHaveLength(1);
      await expect(stat(join(dir,"b","private"))).rejects.toMatchObject({code:"ENOENT"});
      const store = join(dir,"b","private");
      await mkdir(store, {mode:0o700});
      const busy = join(store,".security-check.lock");
      await mkdir(busy);
      await unlink(mismatch);
      await expect.poll(standby.output, eventually).toContain("busy or unavailable");
      await rmdir(busy);
      await expect.poll(standby.output, eventually).toContain("Security: findings");
      expect(standby.output().match(/starting a replacement/g)).toHaveLength(1);
      const accepted = await run("a","daily").done;
      expect(accepted.output).toContain("last weekly: 0 advisories, 1 code flags");
      expect(await pending()).toHaveLength(0);
      const receipt = (name: string) => readFile(join(dir,name,"private","weekly-receipt.json"), "utf8");
      expect(await receipt("a")).toBe(await receipt("b"));
    } finally { paused.close(); }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("automatic standby leaves a healthy slow scan alone and rejects readers", async () => {
    const denied = run("b","standby",{ ARCANE_SECURITY_RECOVERY: join(dir,"reader") });
    expect((await denied.done).code).toBe(1);
    for (const name of ["a","b"]) await writeFile(join(dir,name,"repo","issue.js"),"eval(input)");
    const paused = await pauseAt("observe");
    try {
      const backup = run("b","standby");
      await expect.poll(backup.output).toContain("Standby waiting");
      await new Promise(done => setTimeout(done, 4500));
      expect(backup.output()).not.toContain("starting a replacement");
      paused.release();
      expect((await paused.older.done).output).toContain("Security: findings");
    } finally { paused.close(); }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("persists the automatic retry cap, fences late claims and permits one winner", async () => {
    const { coordinator, requestRecovery } = await import("../src/modules/security-coordinator.js");
    const config = JSON.parse(await readFile(join(dir,"server"),"utf8"));
    config.database = join(dir,"authority","second");
    const start = async () => {
      const server = coordinator(config);
      server.listen(0,"127.0.0.1");
      await once(server,"listening");
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("No port");
      config.url = "http://127.0.0.1:" + address.port;
      return async () => { server.close(); await once(server,"close"); };
    };
    let close = await start();
    const clock = vi.spyOn(Date,"now");
    try {
      const binding = sha("scope");
      const poll = () => requestRecovery(config,{operation:"poll"});
      const claim = (generation: number) => requestRecovery(config,{operation:"claim",generation,id:randomUUID(),binding});
      const begin = () => requestRecovery(config,{operation:"begin",id:randomUUID(),binding,monitored:true});
      const manual = await requestRecovery(config,{operation:"begin",id:randomUUID(),binding});
      await expect(requestRecovery(config,{operation:"heartbeat",binding,ticket:manual.ticket})).rejects.toThrow();
      clock.mockReturnValue(Date.now()+4000);
      expect((await poll()).binding).toBeUndefined();
      const initial = (await begin()).ticket!;
      const now = Date.now();
      clock.mockReturnValue(now+4000);
      expect((await poll()).generation).toBe(2);
      const renew = () => requestRecovery(config,{operation:"heartbeat",ticket:initial,binding});
      await renew();
      expect((await claim(2)).ticket).toBeUndefined();
      clock.mockReturnValue(now+8000);
      const winners = await Promise.all([claim(2),claim(2)]);
      expect(winners.filter(value => value.ticket)).toHaveLength(1);
      await expect(renew()).rejects.toThrow();
      await close();
      close = await start();
      expect((await poll()).binding).toBeUndefined();
      clock.mockReturnValue(now+12000);
      expect((await claim(2)).ticket).toBeUndefined();
      expect((await claim(3)).ticket?.generation).toBe(4);
      clock.mockReturnValue(now+16000);
      expect((await poll()).exhausted).toBe(true);
      expect((await claim(4)).ticket).toBeUndefined();
      expect((await begin()).ticket?.generation).toBe(5);
      clock.mockReturnValue(now+20000);
      expect((await poll()).exhausted).toBe(true);
    } finally { clock.mockRestore(); await close(); }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it.each(["busy", "changed"])("binds automatic markers before a %s checkout can strand them", async problem => {
    const { checkSecurity } = await import("../src/modules/security-check.js");
    const { recoveryConfig, requestRecovery, openDatabase } = await import("../src/modules/security-coordinator.js");
    const { recoverySource } = await import("../src/modules/security-coordinated-check.js");
    const { currentRecoveryScope } = await import("../src/modules/security-snapshot.js");
    const home = join(dir,"a"), root = join(home,"repo"), store = join(home,"private");
    const options = {home, store, feed, feedDigest:pin, recovery:join(dir,"producer")};
    const config = await recoveryConfig(options.recovery, root);
    const { binding } = await currentRecoveryScope(await recoverySource(root, options, config));
    const id = randomUUID();
    const { ticket } = await requestRecovery(config,{operation:"begin",id,binding,monitored:true});
    const file = join(root,"changed");
    await mkdir(store,{mode:0o700});
    const lock = openDatabase(join(store,".recovery-lock.sqlite"));
    try {
      if (problem === "busy") lock.exec("BEGIN EXCLUSIVE");
      else await writeFile(file,"test");
      await expect(checkSecurity(root,"weekly",options,{id, ticket:ticket!, config})).rejects.toThrow();
      expect(await pending()).toEqual([id]);
    } finally { lock.close(); }
    if (problem === "changed") await unlink(file);
    expect((await run("b","weekly").done).code).toBe(0);
    expect((await run("a","daily").done).code).toBe(0);
    expect(await pending()).toHaveLength(0);
    expect((await readdir(store)).filter(name => name.startsWith(".weekly-pending-"))).toEqual([]);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("rejects unsafe automatic settings, reader polling and checkout-local stores", async () => {
    const { takeoverPolicy } = await import("../src/modules/security-takeover.js");
    const { recoveryConfig, requestRecovery } = await import("../src/modules/security-coordinator.js");
    expect(takeoverPolicy()).toBeUndefined();
    expect(takeoverPolicy({})).toEqual({heartbeatSeconds:30,silenceSeconds:300,maxReplacements:2});
    for (const invalid of [{heartbeatSeconds:0},{silenceSeconds:2},{maxReplacements:0},{maxReplacements:11},
      {heartbeatSeconds:0.5},{silenceSeconds:86401},{typo:1},[]]) {
      expect(() => takeoverPolicy(invalid as never)).toThrow();
    }
    const root = join(dir,"b","repo");
    const config = await recoveryConfig(join(dir,"producer"),root);
    await expect(requestRecovery({...config,writer:reader},{operation:"poll"})).rejects.toThrow();
    for (const store of ["relative",root,join(root,"store")]) {
      expect((await run("b","standby",{ARCANE_SECURITY_STORE:store}).done).code).toBe(1);
    }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("automatic standby polls afresh after a lost claim and uses the granted heartbeat", async () => {
    const { standby } = await import("../src/modules/security-standby.js");
    const service = await import("../src/modules/security-coordinator.js");
    const checks = await import("../src/modules/security-coordinated-check.js");
    const { currentRecoveryScope } = await import("../src/modules/security-snapshot.js");
    const home = join(dir,"b"), root = join(home,"repo"), store = join(home,"private");
    const options = {home,store,feed,feedDigest:pin,recovery:join(dir,"producer")};
    const config = await service.recoveryConfig(options.recovery,root);
    const { binding } = await currentRecoveryScope(await checks.recoverySource(root,options,config));
    await service.requestRecovery(config,{operation:"begin",binding,id:randomUUID(),monitored:true});
    const actual = service.requestRecovery;
    let lost = false;
    const pulse = vi.spyOn(checks,"heartbeat");
    const operations: string[] = [];
    const mock = vi.spyOn(service,"requestRecovery").mockImplementation(async (cfg,req) => {
      operations.push(req.operation);
      const value = await actual(cfg,req);
      if (req.operation === "claim") {
        if (!lost) {
          lost = true;
          throw new Error("lost reply");
        }
        return {...value,interval:2};
      }
      return value;
    });
    const messages: string[] = [];
    const stop = new AbortController();
    try {
      await standby(root, options, message => {
        messages.push(message);
        if (message.startsWith("Security:")) stop.abort();
      }, stop.signal);
      expect(operations.filter(op => op === "claim")).toHaveLength(2);
      expect(operations.slice(operations.indexOf("claim")+1,operations.lastIndexOf("claim"))).toContain("poll");
      expect(messages.join(" ")).toContain("Claim unconfirmed");
      expect(messages.at(-1)).toContain("Security: checked");
      expect(pulse.mock.calls[0][2]).toBe(2);
    } finally { stop.abort(); mock.mockRestore(); pulse.mockRestore(); }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("keeps automatic standby idle for unavailable inputs, locks and exhausted work", async () => {
    const { standby } = await import("../src/modules/security-standby.js");
    const service = await import("../src/modules/security-coordinator.js");
    const { recoverySource } = await import("../src/modules/security-coordinated-check.js");
    const { currentRecoveryScope } = await import("../src/modules/security-snapshot.js");
    const home = join(dir,"b"), root = join(home,"repo"), store = join(home,"private");
    const options = {home,store,feed,feedDigest:pin,recovery:join(dir,"producer")};
    const config = await service.recoveryConfig(options.recovery,root);
    const { binding } = await currentRecoveryScope(await recoverySource(root,options,config));
    const mock = vi.spyOn(service,"requestRecovery");
    const offer = {interval:1,binding,generation:1,pending:true,observations:[]};
    try {
      const stopAfterMessage = async () => {
        const stop = new AbortController();
        const messages: string[] = [];
        await standby(root,options,message => { messages.push(message); stop.abort(); },stop.signal);
        return messages[0];
      };
      mock.mockResolvedValueOnce({...offer,exhausted:true});
      expect(await stopAfterMessage()).toContain("limit reached");
      mock.mockResolvedValueOnce({...offer,binding:sha("different")});
      expect(await stopAfterMessage()).toContain("do not match");
      await mkdir(store,{mode:0o700});
      const guard = service.openDatabase(join(store,".recovery-lock.sqlite"));
      try {
        guard.exec("BEGIN EXCLUSIVE");
        mock.mockResolvedValueOnce(offer);
        expect(await stopAfterMessage()).toContain("busy or unavailable");
      } finally { guard.close(); }
      expect(mock.mock.calls.every(([,req]) => req.operation === "poll")).toBe(true);
      mock.mockRejectedValue(new Error("offline"));
      const warnings: string[] = [];
      await expect(standby(root,options,message => warnings.push(message))).rejects.toThrow("Coordinator unavailable");
      expect(warnings).toHaveLength(1);
      expect(mock).toHaveBeenCalledTimes(6);
    } finally { mock.mockRestore(); }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("stops automatic check-ins after completion and tolerates a failed check-in", async () => {
    const { heartbeat } = await import("../src/modules/security-coordinated-check.js");
    const service = await import("../src/modules/security-coordinator.js");
    const config = await service.recoveryConfig(join(dir,"producer"),join(dir,"a","repo"));
    const ticket = {generation:1,binding:sha("fixture"),nonce:randomUUID(),ids:[randomUUID()]};
    const stop = new AbortController();
    const mock = vi.spyOn(service,"requestRecovery").mockRejectedValue(new Error("offline"));
    vi.useFakeTimers({toFake:["setInterval","clearInterval"]});
    try {
      heartbeat(config,ticket,1,stop.signal);
      await vi.advanceTimersByTimeAsync(2000);
      stop.abort();
      await vi.advanceTimersByTimeAsync(1000);
      expect(mock).toHaveBeenCalledTimes(2);
      expect(mock).toHaveBeenCalledWith(config,{operation:"heartbeat",binding:ticket.binding,ticket});
    } finally { stop.abort(); vi.useRealTimers(); mock.mockRestore(); }
  });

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
