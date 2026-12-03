import * as fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { check, inventory } from './deployment-checks.mjs';

const [mode, app] = process.argv.slice(2);
check(path.isAbsolute(app), 'An absolute staging directory is required');
if (mode === 'dependencies') {
  // Next traces local environment files. Never ship them with application code.
  for (const name of await fs.readdir(app)) {
    if (name.startsWith('.env')) await fs.rm(path.join(app, name));
  }
  // Include complete native packages and their runtime dependencies, since
  // standalone tracing can omit files loaded dynamically by native libraries.
  const copied = new Set();
  async function copy(name, parent = path.join(process.cwd(), 'package.json'), optional = false) {
    let source;
    for (const directory of createRequire(parent).resolve.paths(name)) {
      const candidate = path.join(directory, name, 'package.json');
      try { await fs.access(candidate); source = candidate; break; }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    if (!source && optional) return;
    check(source, 'Required dependency missing');
    if (copied.has(source)) return;
    copied.add(source);
    const relative = path.relative(path.join(process.cwd(), 'node_modules'), path.dirname(source));
    check(!relative.startsWith('..'), 'Dependency is outside node_modules');
    await fs.cp(path.dirname(source), path.join(app, 'node_modules', relative), { recursive: true });
    const pkg = JSON.parse(await fs.readFile(source));
    for (const dependency of Object.keys(pkg.dependencies || {})) await copy(dependency, source);
    for (const dependency of Object.keys(pkg.optionalDependencies || {})) await copy(dependency, source, true);
  }
  await copy('sharp');
} else {
  check(mode === 'manifest', 'Unknown packaging operation');
  const commit = process.env.DEPLOY_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  check(/^[a-f0-9]{40}$/.test(commit), 'Invalid build commit');
  const { config } = JSON.parse(await fs.readFile(path.join(app, '.next/required-server-files.json')));
  const release = { commit, basePath: config.basePath, nodeVersion: process.versions.node, platform: process.platform, arch: process.arch };
  await fs.writeFile(path.join(app, 'release.json'), JSON.stringify(release));
  const files = await inventory(app);
  const sizes = {};
  for (const file of Object.keys(files)) sizes[file] = (await fs.stat(path.join(app, file))).size;
  check(!Object.keys(files).some(file => /(^|\/)(?:\.env[^/]*|\.data|accounts\.json)(\/|$)/.test(file)), 'Private data found in standalone output; package aborted');
  await fs.writeFile(path.join(app, 'release-manifest.json'), JSON.stringify({ ...release, files, sizes }));
}
