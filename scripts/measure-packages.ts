import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, statSync, readdirSync, symlinkSync, existsSync, readFileSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInstance, discard } from "../src/instance.ts";
import { bringPackages } from "../src/packages.ts";
import { monitorEventLoopDelay } from "node:perf_hooks";
for (const count of [5000, 20000, 60000]) {
  const dir = mkdtempSync(join(tmpdir(), "mp-")); process.env.FCRPG_INSTANCES = mkdtempSync(join(tmpdir(), "mpi-"));
  const g = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd: dir });
  g("init", "-q"); writeFileSync(join(dir, ".gitignore"), "node_modules\n"); g("add", "-A"); g("commit", "-qm", "x");
  const body = Buffer.alloc(9000, "x"); // about the average size of a file in node_modules
  for (let i = 0; i < count; i++) { const d = join(dir, "node_modules", `p${Math.floor(i / 40)}`, i % 40 < 20 ? "lib" : "src"); if (i % 20 === 0) mkdirSync(d, { recursive: true }); writeFileSync(join(d, `${i}.js`), body); }
  mkdirSync(join(dir, "packages", "one"), { recursive: true }); writeFileSync(join(dir, "packages", "one", "a.js"), "1");
  symlinkSync(join(dir, "packages", "one"), join(dir, "node_modules", "one"), "junction");
  const other = mkdtempSync(join(tmpdir(), "mpo-")); writeFileSync(join(other, "precious.txt"), "1"); mkdirSync(join(other, "deep")); writeFileSync(join(other, "deep", "precious.txt"), "1");
  symlinkSync(other, join(dir, "node_modules", "other"), "junction");
  const inst = await createInstance(dir, "m1");
  mkdirSync(join(inst.path, "packages", "one"), { recursive: true });
  const lag = monitorEventLoopDelay({ resolution: 10 }); lag.enable();
  const t = performance.now(); const r = await bringPackages(dir, inst.path);
  const ms = performance.now() - t; lag.disable();
  console.log("  outside link in the copy:", existsSync(join(inst.path, "node_modules", "other", "precious.txt")));
  const l = join(inst.path, "node_modules", "one");
  writeFileSync(join(l, "b.js"), "2");
  console.log(process.platform, count, "files:", (ms / 1000).toFixed(1), "s, longest pause", Math.round(lag.max / 1e6), "ms,", Math.round(count * 9000 / 1e6), "MB,", JSON.stringify(r), "link:", lstatSync(l).isSymbolicLink(), "leads to the copy:", existsSync(join(inst.path, "packages", "one", "b.js")) && !existsSync(join(dir, "packages", "one", "b.js")));
  const t2 = performance.now(); await discard(dir, inst).catch((e) => console.log("discard:", String(e).slice(0, 200))); console.log("  thrown away in", ((performance.now() - t2) / 1000).toFixed(1), "s, gone:", !existsSync(inst.path), "own files still there:", existsSync(join(dir, "packages", "one", "a.js")) && readdirSync(join(dir, "node_modules")).length, "OUTSIDE FILES SAFE:", existsSync(join(other, "precious.txt")) && existsSync(join(other, "deep", "precious.txt")));
}
