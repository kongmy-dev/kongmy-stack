#!/usr/bin/env bun
/**
 * Discover and run verify scripts across all modules and skeleton packages.
 * Exit 0 if all pass, nonzero if any fail.
 *
 * Usage: bun scripts/verify-all.ts
 */

import * as fs from "fs/promises";
import * as path from "path";
import { spawn } from "bun";

interface PackageJson {
  name?: string;
  scripts?: Record<string, string>;
}

async function findPackagesWithVerify(): Promise<Array<{ name: string; dir: string }>> {
  const results: Array<{ name: string; dir: string }> = [];

  // Check modules/*/package.json (only if node_modules exists, since modules are vendored)
  const modulesDir = "modules";
  try {
    const entries = await fs.readdir(modulesDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const pkgPath = path.join(modulesDir, entry.name, "package.json");
      const nmPath = path.join(modulesDir, entry.name, "node_modules");
      try {
        // Modules are standalone packages: install deps if missing, then verify.
        // Silently skipping "uninstalled" modules would mean never verifying anything.
        try {
          await fs.stat(nmPath);
        } catch {
          const install = Bun.spawnSync(["bun", "install"], { cwd: path.join(modulesDir, entry.name) });
          if (install.exitCode !== 0) {
            console.error(`bun install failed for ${entry.name}`);
          }
        }

        const content = await fs.readFile(pkgPath, "utf-8");
        const pkg: PackageJson = JSON.parse(content);
        if (pkg.scripts?.verify) {
          results.push({
            name: pkg.name || entry.name,
            dir: path.join(modulesDir, entry.name),
          });
        }
      } catch {
        // Not a valid package, skip
      }
    }
  } catch {
    // modules/ doesn't exist
  }

  // Check skeleton/packages/*/package.json
  const skeletonPkgsDir = "skeleton/packages";
  try {
    const entries = await fs.readdir(skeletonPkgsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const pkgPath = path.join(skeletonPkgsDir, entry.name, "package.json");
      try {
        const content = await fs.readFile(pkgPath, "utf-8");
        const pkg: PackageJson = JSON.parse(content);
        if (pkg.scripts?.verify) {
          results.push({
            name: pkg.name || entry.name,
            dir: path.join(skeletonPkgsDir, entry.name),
          });
        }
      } catch {
        // Not a valid package, skip
      }
    }
  } catch {
    // skeleton/packages/ doesn't exist
  }

  // Check skeleton/apps/*/package.json
  const skeletonAppsDir = "skeleton/apps";
  try {
    const entries = await fs.readdir(skeletonAppsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const pkgPath = path.join(skeletonAppsDir, entry.name, "package.json");
      try {
        const content = await fs.readFile(pkgPath, "utf-8");
        const pkg: PackageJson = JSON.parse(content);
        if (pkg.scripts?.verify) {
          results.push({
            name: pkg.name || entry.name,
            dir: path.join(skeletonAppsDir, entry.name),
          });
        }
      } catch {
        // Not a valid package, skip
      }
    }
  } catch {
    // skeleton/apps/ doesn't exist
  }

  return results;
}

/**
 * Gate modules/ against skeleton's biome config (modules/biome.json extends it),
 * for both `format` and `lint`.
 *
 * This is not cosmetics. `add.ts` vendors modules/<name> into a consumer's
 * packages/<name>, where skeleton's `ci` — which runs format:check AND lint — is
 * what grades them. An unformatted or lint-dirty module therefore lands as a red
 * CI in someone else's repo, and they cannot fix it locally: a modified copy
 * diverges from its .vendor.json hashes, and add.ts then refuses the next pull.
 * Clean is the template's problem to solve before it ships, not the consumer's
 * after.
 */
async function checkModulesBiome(subcommand: "format" | "lint"): Promise<boolean> {
  const biome = path.resolve("skeleton/node_modules/.bin/biome");
  try {
    await fs.stat(biome);
  } catch {
    // Skipping silently would make this gate decorative — the exact failure mode
    // it exists to prevent.
    console.error(`✗ biome not found at ${biome}`);
    console.error(`   run \`bun install\` in skeleton/ first`);
    return false;
  }

  const biomeArgs = subcommand === "format" ? ["format"] : ["check"];
  const proc = spawn([biome, ...biomeArgs, "--error-on-warnings", "."], {
    cwd: "modules",
    stdout: "pipe",
    stderr: "pipe",
  });
  if ((await proc.exited) === 0) {
    console.log(`✓ modules ${subcommand}\n`);
    return true;
  }

  const out = await Bun.readableStreamToText(proc.stdout!);
  console.error(`✗ modules fail biome ${subcommand} — run \`bun run ${subcommand}\` in modules/`);
  console.error(out.split("\n").slice(-25).join("\n"));
  return false;
}

/**
 * Run the tests for this repo's own scripts/.
 *
 * scripts/add.ts is how every consumer receives code, and it had no tests: it lives at the repo
 * root, outside skeleton's workspace and outside modules/, so no runner ever looked here.
 * fresh-clone-check *executes* add.ts, which is not the same as testing it — it reproduced two
 * workspace bugs without noticing either, because the thing downstream of it (bun) tolerated the
 * damage and a consumer's stricter runner did not.
 */
async function checkRootScripts(): Promise<boolean> {
  const proc = spawn(["bun", "test", "scripts/"], { stdout: "pipe", stderr: "pipe" });
  const exitCode = await proc.exited;
  // bun test reports to stderr.
  const out = await Bun.readableStreamToText(proc.stderr!);

  if (exitCode === 0) {
    const summary = out.split("\n").find((l) => l.includes("pass")) ?? "";
    console.log(`✓ root scripts tests${summary ? ` — ${summary.trim()}` : ""}\n`);
    return true;
  }

  console.error("✗ root scripts tests failed");
  console.error(out.split("\n").slice(-25).join("\n"));
  return false;
}

async function main() {
  console.log("🔍 Discovering packages with verify scripts...\n");

  const modulesFormatOk = await checkModulesBiome("format");
  const modulesLintOk = await checkModulesBiome("lint");
  const rootScriptsOk = await checkRootScripts();

  const packages = await findPackagesWithVerify();

  if (packages.length === 0) {
    console.log("ℹ️  No packages with verify scripts found");
    process.exit(modulesFormatOk && modulesLintOk && rootScriptsOk ? 0 : 1);
  }

  console.log(`Found ${packages.length} package(s) with verify scripts:\n`);

  const results: Array<{ name: string; pass: boolean; duration: number }> = [];

  for (let i = 0; i < packages.length; i++) {
    const pkg = packages[i];
    process.stdout.write(`[${i + 1}/${packages.length}] ${pkg.name}... `);

    const startTime = Date.now();

    try {
      const proc = spawn(["bun", "run", "verify"], {
        cwd: pkg.dir,
        stdout: "pipe",
        stderr: "pipe",
      });

      const exitCode = await proc.exited;
      const duration = Date.now() - startTime;

      if (exitCode === 0) {
        console.log(`✓ (${duration}ms)`);
        results.push({ name: pkg.name, pass: true, duration });
      } else {
        console.log(`✗`);
        // Print stderr on failure
        const stderr = await Bun.readableStreamToText(proc.stderr!);
        const stdout = await Bun.readableStreamToText(proc.stdout!);
        console.error(`   ${pkg.name} failed (${duration}ms):`);
        if (stdout) {
          const lines = stdout.split("\n").slice(-10).join("\n");
          console.error(`   ${lines}`);
        }
        if (stderr) {
          const lines = stderr.split("\n").slice(-10).join("\n");
          console.error(`   ${lines}`);
        }
        results.push({ name: pkg.name, pass: false, duration });
      }
    } catch (err) {
      console.log(`✗ (exception)`);
      console.error(`   ${err instanceof Error ? err.message : String(err)}`);
      results.push({ name: pkg.name, pass: false, duration: 0 });
    }
  }

  // Summary table
  console.log("\n" + "=".repeat(60));
  console.log("Summary");
  console.log("=".repeat(60));
  console.log();
  console.log("Package".padEnd(40) + "Status".padEnd(10) + "Duration");
  console.log("-".repeat(60));
  for (const result of results) {
    const status = result.pass ? "✓ PASS" : "✗ FAIL";
    console.log(result.name.padEnd(40) + status.padEnd(10) + `${result.duration}ms`);
  }

  const passCount = results.filter((r) => r.pass).length;
  const totalTime = results.reduce((sum, r) => sum + r.duration, 0);

  console.log("-".repeat(60));
  console.log("modules format".padEnd(40) + (modulesFormatOk ? "✓ PASS" : "✗ FAIL"));
  console.log("modules lint".padEnd(40) + (modulesLintOk ? "✓ PASS" : "✗ FAIL"));
  console.log("root scripts tests".padEnd(40) + (rootScriptsOk ? "✓ PASS" : "✗ FAIL"));
  console.log(
    `Total: ${passCount}/${results.length} passed ${passCount === results.length ? "✓" : "✗"} (${totalTime}ms)`
  );
  console.log();

  if (!modulesFormatOk) {
    console.error("❌ modules are not biome-clean");
    process.exit(1);
  }

  if (!modulesLintOk) {
    console.error("❌ modules have lint violations");
    process.exit(1);
  }

  if (!rootScriptsOk) {
    console.error("❌ root scripts tests failed");
    process.exit(1);
  }

  if (passCount !== results.length) {
    console.error("❌ Some verify scripts failed");
    process.exit(1);
  } else {
    console.log("✅ All verify scripts passed");
    process.exit(0);
  }
}

main().catch((err) => {
  console.error(`Fatal error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
