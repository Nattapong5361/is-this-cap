import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const RUNTIME_EXTS = new Set(['.js', '.binarypb', '.data', '.wasm', '.tflite']);

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function copyMediapipeHands() {
  const srcDir = join(ROOT, 'node_modules', '@mediapipe', 'hands');
  const destDir = join(ROOT, 'vendor', 'mediapipe', 'hands');
  const entries = await readdir(srcDir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && RUNTIME_EXTS.has(extname(entry.name)))
    .map((entry) => entry.name)
    .sort();

  if (files.length === 0) {
    throw new Error(`No @mediapipe/hands runtime assets found in ${srcDir}`);
  }

  await mkdir(destDir, { recursive: true });
  await Promise.all(files.map((name) => copyFile(join(srcDir, name), join(destDir, name))));
  console.log(`Copied ${files.length} MediaPipe Hands files to ${destDir}`);
}

async function copyKatex() {
  const srcDir = join(ROOT, 'node_modules', 'katex', 'dist');
  const destDir = join(ROOT, 'vendor', 'katex');
  const destFontsDir = join(destDir, 'fonts');

  await mkdir(destFontsDir, { recursive: true });
  await copyFile(join(srcDir, 'katex.min.js'), join(destDir, 'katex.min.js'));
  await copyFile(join(srcDir, 'katex.min.css'), join(destDir, 'katex.min.css'));

  const fontEntries = await readdir(join(srcDir, 'fonts'), { withFileTypes: true });
  const fontFiles = fontEntries.filter((entry) => entry.isFile()).map((entry) => entry.name).sort();
  await Promise.all(
    fontFiles.map((name) => copyFile(join(srcDir, 'fonts', name), join(destFontsDir, name)))
  );
  console.log(`Copied KaTeX JS/CSS and ${fontFiles.length} font files to ${destDir}`);
}

async function bundleQrcodeBrowser(entryPath) {
  const modules = new Map();
  const order = [];

  async function visit(filePath) {
    const resolvedPath = resolve(filePath);
    if (modules.has(resolvedPath)) return resolvedPath;

    const source = await readFile(resolvedPath, 'utf8');
    const id = order.length;
    modules.set(resolvedPath, { id, source, deps: {} });
    order.push(resolvedPath);

    const moduleRequire = createRequire(resolvedPath);
    const reqMatches = source.matchAll(/require\(\s*(['"])([^'"]+)\1\s*\)/g);
    const depMap = {};
    for (const match of reqMatches) {
      const specifier = match[2];
      const depResolved = moduleRequire.resolve(specifier);
      depMap[specifier] = await visit(depResolved);
    }
    modules.get(resolvedPath).deps = depMap;
    return resolvedPath;
  }

  const entryId = modules.get(await visit(entryPath))?.id ?? 0;
  const tableEntries = order.map((filePath) => {
    const mod = modules.get(filePath);
    const depJson = JSON.stringify(
      Object.fromEntries(
        Object.entries(mod.deps).map(([spec, depPath]) => [spec, modules.get(depPath).id])
      )
    );
    return `${mod.id}:[function(require,module,exports){\n${mod.source}\n},${depJson}]`;
  });

  return `(function(global){\n` +
    `var __modules={${tableEntries.join(',\n')}};\n` +
    `var __cache={};\n` +
    `function __req(id){\n` +
    `  if(__cache[id])return __cache[id].exports;\n` +
    `  var entry=__modules[id];\n` +
    `  var mod={exports:{}};\n` +
    `  __cache[id]=mod;\n` +
    `  entry[0](function(spec){return __req(entry[1][spec]);},mod,mod.exports);\n` +
    `  return mod.exports;\n` +
    `}\n` +
    `global.QRCode=__req(${entryId});\n` +
    `})(typeof globalThis!=='undefined'?globalThis:window);\n`;
}

async function copyQrcode() {
  const destDir = join(ROOT, 'vendor', 'qrcode');
  const destFile = join(destDir, 'qrcode.min.js');
  const buildMin = join(ROOT, 'node_modules', 'qrcode', 'build', 'qrcode.min.js');
  const buildFull = join(ROOT, 'node_modules', 'qrcode', 'build', 'qrcode.js');
  const browserEntry = join(ROOT, 'node_modules', 'qrcode', 'lib', 'browser.js');

  await mkdir(destDir, { recursive: true });
  if (await exists(buildMin)) {
    await copyFile(buildMin, destFile);
    console.log(`Copied qrcode.min.js to ${destFile}`);
    return;
  }
  if (await exists(buildFull)) {
    await copyFile(buildFull, destFile);
    console.log(`Copied qrcode.js to ${destFile}`);
    return;
  }
  const bundle = await bundleQrcodeBrowser(browserEntry);
  await writeFile(destFile, bundle, 'utf8');
  console.log(`Bundled browser QRCode to ${destFile}`);
}

async function main() {
  await Promise.all([copyMediapipeHands(), copyKatex(), copyQrcode()]);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
