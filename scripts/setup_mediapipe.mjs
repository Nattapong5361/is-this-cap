import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = join(ROOT, 'node_modules', '@mediapipe', 'hands');
const DEST_DIR = join(ROOT, 'vendor', 'mediapipe', 'hands');
const RUNTIME_EXTS = new Set(['.js', '.binarypb', '.data', '.wasm', '.tflite']);

async function main() {
  const entries = await readdir(SRC_DIR, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && RUNTIME_EXTS.has(extname(entry.name)))
    .map((entry) => entry.name)
    .sort();

  if (files.length === 0) {
    throw new Error(`No @mediapipe/hands runtime assets found in ${SRC_DIR}`);
  }

  await mkdir(DEST_DIR, { recursive: true });
  await Promise.all(
    files.map((name) => copyFile(join(SRC_DIR, name), join(DEST_DIR, name)))
  );

  console.log(`Copied ${files.length} MediaPipe Hands runtime files to ${DEST_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
