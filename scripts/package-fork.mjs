// Build a co-installable Windows edition without changing the upstream build or its development IDs.
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.join(root, 'out');
await mkdir(out, { recursive: true });
const stage = await mkdtemp(path.join(out, 'side-build-'));
const at = name => path.join(stage, name);
const original = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

function isolate(text) {
  return text.replaceAll('ompDesk', 'marselDesk').replaceAll('OMP Desk', 'OMP Desk Fork')
    .replaceAll('omp[.]session', 'marselTerminal[.]session')
    .replace(/\bomp\.(session|shellTerminal|settings|detail|usageStatus)\b/g, 'marselTerminal.$1')
    .replace(/\bomp-(artifact|session-file|file-observation|diagnostics|session)\b(?!-)/g, 'marsel-$1')
    .replaceAll('"omp-desk"', '"omp-desk-fork"');
}

try {
  for (const name of ['src', 'scripts', 'media', 'licenses', 'LICENSE', 'README.md', 'CHANGELOG.md', 'THIRD_PARTY_NOTICES.txt', '.vscodeignore', 'package-lock.json', 'tsconfig.json', 'esbuild.mjs']) {
    await cp(path.join(root, name), at(name), { recursive: true });
  }
  await symlink(path.join(root, 'node_modules'), at('node_modules'), 'junction');
  const manifest = JSON.parse(isolate(JSON.stringify(original)));
  manifest.publisher = 'marselarts';
  manifest.repository.url = 'https://github.com/marselarts/omp-desk.git';
  manifest.homepage = 'https://github.com/marselarts/omp-desk';
  manifest.bugs.url = `${manifest.homepage}/issues`;
  const c = manifest.contributes;
  for (const key of Object.keys(c.configuration.properties)) if (key.startsWith('omp.')) delete c.configuration.properties[key];
  c.keybindings = c.keybindings.filter(binding => binding.when?.includes('marselTerminal[.]session'));
  await writeFile(at('package.json'), JSON.stringify(manifest, null, 2));
  for (const file of await readdir(at('src'), { recursive: true })) {
    if (!/\.tsx?$/.test(file) || file.endsWith('.test.ts')) continue;
    const target = at(path.join('src', file));
    const source = await readFile(target, 'utf8');
    let text = isolate(source);
    // A new install must never migrate the original extension's settings or register its hidden aliases.
    if (['legacy-settings.ts', 'legacy-aliases.ts'].includes(path.basename(file))) {
      text = text.replaceAll('omp.', 'marselLegacy.').replaceAll('workbench.view.extension.omp"', 'workbench.view.extension.marselLegacy"');
    }
    if (text !== source) await writeFile(target, text);
  }
  const target = 'win32-x64';
  execFileSync(process.execPath, ['scripts/package-vsix.mjs', target], { cwd: stage, stdio: 'inherit' });
  const bundle = `${manifest.name}-${target}-${manifest.version}.vsix`;
  await cp(at(`out/${bundle}`), path.join(out, bundle));
} finally {
  await rm(stage, { recursive: true, force: true });
}
