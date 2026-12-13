import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants as zlibConstants, gzip } from 'node:zlib';

const brotliAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const CERT_DIR = path.join(ROOT_DIR, '.cert');
const PORT = Number(process.env.PORT || 4173);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 4443);
const HOST = process.env.HOST || '0.0.0.0';
const USE_TUNNEL = process.argv.includes('--tunnel') || process.env.PUBLIC_TUNNEL === '1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.tflite': 'application/octet-stream',
  '.binarypb': 'application/octet-stream',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf'
};

const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.svg',
  '.wasm',
  '.data',
  '.tflite',
  '.binarypb'
]);
const compressedCache = new Map();
const MAX_CACHE_ENTRIES = 64;

function getCacheControl(relativePath) {
  const normalized = relativePath.replace(/\\/g, '/');
  if (normalized.startsWith('vendor/') || normalized.startsWith('assets/')) {
    return 'public, max-age=86400';
  }
  return 'no-cache';
}

function selectEncoding(acceptEncodingHeader) {
  const raw = String(acceptEncodingHeader || '');
  if (/\bbr\b/i.test(raw)) return 'br';
  if (/\bgzip\b/i.test(raw)) return 'gzip';
  return null;
}

async function getCompressedBody(targetPath, stat, rawBody, encoding) {
  const key = `${targetPath}|${Math.trunc(stat.mtimeMs)}|${stat.size}|${encoding}`;
  if (compressedCache.has(key)) {
    return compressedCache.get(key);
  }
  const compressed =
    encoding === 'br'
      ? await brotliAsync(rawBody, {
          params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 }
        })
      : await gzipAsync(rawBody, { level: 6 });

  if (compressedCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = compressedCache.keys().next().value;
    compressedCache.delete(oldestKey);
  }
  compressedCache.set(key, compressed);
  return compressed;
}

function ipRank(ip) {
  if (ip.startsWith('192.168.')) return 0;
  if (ip.startsWith('10.')) return 1;
  return 2;
}

function getLanIpv4Addresses() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (entry && entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.')) {
        if (!ips.includes(entry.address)) ips.push(entry.address);
      }
    }
  }
  return ips.sort((a, b) => ipRank(a) - ipRank(b) || a.localeCompare(b));
}

function findOpenSslBinary() {
  const candidates = ['openssl'];
  if (process.platform === 'win32') {
    candidates.push('C:\\Program Files\\Git\\usr\\bin\\openssl.exe');
  }
  for (const bin of candidates) {
    try {
      execFileSync(bin, ['version'], { stdio: 'ignore' });
      return bin;
    } catch {
      // Try next candidate.
    }
  }
  return null;
}

function ensureSelfSignedCert(lanIps) {
  if (process.env.NO_HTTPS === '1') return null;
  const opensslBin = findOpenSslBinary();
  if (!opensslBin) return null;

  const keyPath = path.join(CERT_DIR, 'lan-key.pem');
  const certPath = path.join(CERT_DIR, 'lan-cert.pem');
  const sanPath = path.join(CERT_DIR, 'lan-san.txt');
  const san = ['DNS:localhost', 'IP:127.0.0.1', ...lanIps.map((ip) => `IP:${ip}`)].join(',');

  try {
    fsSync.mkdirSync(CERT_DIR, { recursive: true });
    const hasMatch =
      fsSync.existsSync(keyPath) &&
      fsSync.existsSync(certPath) &&
      fsSync.existsSync(sanPath) &&
      fsSync.readFileSync(sanPath, 'utf8').trim() === san;

    if (!hasMatch) {
      execFileSync(
        opensslBin,
        [
          'req',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-nodes',
          '-sha256',
          '-days',
          '365',
          '-keyout',
          keyPath,
          '-out',
          certPath,
          '-subj',
          '/CN=is-this-cap.local',
          '-addext',
          `subjectAltName=${san}`
        ],
        { stdio: 'ignore' }
      );
      fsSync.writeFileSync(sanPath, san);
    }

    return {
      key: fsSync.readFileSync(keyPath),
      cert: fsSync.readFileSync(certPath)
    };
  } catch {
    return null;
  }
}

const lanIps = getLanIpv4Addresses();
const primaryLanIp = lanIps[0] ?? null;
let activeHttpsPort = null;
let publicUrl = null;
let tunnelProvider = null;
let tunnelStarting = USE_TUNNEL;
let tunnelChild = null;

function stripAnsi(text) {
  return String(text).replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '');
}

function findCommand(candidates, args = ['--version']) {
  for (const bin of candidates) {
    try {
      execFileSync(bin, args, { stdio: 'ignore' });
      return bin;
    } catch {
      // Try next candidate.
    }
  }
  return null;
}

function startPublicTunnel() {
  if (!USE_TUNNEL) return;

  const cloudflaredCandidates = ['cloudflared'];
  if (process.platform === 'win32') {
    cloudflaredCandidates.push(
      'D:\\Tools\\windows\\cloudflared\\cloudflared.exe',
      'D:\\Tools\\bin\\cloudflared.cmd'
    );
  }
  const cloudflaredBin = findCommand(cloudflaredCandidates, ['--version']);

  if (cloudflaredBin) {
    tunnelProvider = 'cloudflared';
    tunnelChild = spawn(
      cloudflaredBin,
      ['tunnel', '--url', `http://127.0.0.1:${PORT}`, '--no-autoupdate'],
      { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }
    );
  } else {
    const sshCandidates = ['ssh'];
    if (process.platform === 'win32') {
      sshCandidates.push('C:\\WINDOWS\\System32\\OpenSSH\\ssh.exe');
    }
    const sshBin = findCommand(sshCandidates, ['-V']);
    if (!sshBin) {
      tunnelStarting = false;
      console.warn('Public tunnel requested (--tunnel), but neither cloudflared nor ssh was found.');
      return;
    }
    tunnelProvider = 'localhost.run';
    const nullHosts = process.platform === 'win32' ? 'NUL' : '/dev/null';
    tunnelChild = spawn(
      sshBin,
      [
        '-T',
        '-o', 'StrictHostKeyChecking=no',
        '-o', `UserKnownHostsFile=${nullHosts}`,
        '-o', 'ExitOnForwardFailure=yes',
        '-o', 'ServerAliveInterval=30',
        '-R', `80:127.0.0.1:${PORT}`,
        'nokey@localhost.run'
      ],
      { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }
    );
  }

  console.log(`Starting public HTTPS tunnel (${tunnelProvider})...`);

  const onChunk = (chunk) => {
    const clean = stripAnsi(chunk.toString('utf8'));
    const match = clean.match(/https:\/\/[a-z0-9.-]+\.(?:trycloudflare\.com|lhr\.life)/i);
    if (match && !publicUrl) {
      publicUrl = match[0];
      tunnelStarting = false;
      console.log(`Public Online HTTPS (Any Wi-Fi / 4G / 5G): ${publicUrl}`);
    }
  };

  tunnelChild.stdout?.on('data', onChunk);
  tunnelChild.stderr?.on('data', onChunk);
  tunnelChild.on('exit', () => {
    tunnelStarting = false;
    tunnelChild = null;
  });
  tunnelChild.on('error', () => {
    tunnelStarting = false;
    tunnelChild = null;
  });
}

async function handleRequest(req, res) {
  try {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    let pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === '/__lan-info' || pathname.endsWith('/__lan-info')) {
      const payload = JSON.stringify({
        lanIps,
        primaryLanIp,
        httpPort: PORT,
        httpsPort: activeHttpsPort,
        httpUrl: primaryLanIp ? `http://${primaryLanIp}:${PORT}` : null,
        httpsUrl: primaryLanIp && activeHttpsPort ? `https://${primaryLanIp}:${activeHttpsPort}` : null,
        publicUrl,
        tunnelProvider,
        tunnelStarting
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(payload)
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      res.end(payload);
      return;
    }

    if (pathname === '/') {
      pathname = '/index.html';
    }

    const relativePath = pathname.replace(/^\/+/, '');
    const resolvedPath = path.resolve(ROOT_DIR, relativePath);

    if (
      resolvedPath !== ROOT_DIR &&
      !resolvedPath.startsWith(ROOT_DIR + path.sep)
    ) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    let targetPath = resolvedPath;
    let stat = await fs.stat(targetPath);
    if (stat.isDirectory()) {
      targetPath = path.join(targetPath, 'index.html');
      stat = await fs.stat(targetPath);
    }

    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const etag = `W/"${stat.size}-${Math.trunc(stat.mtimeMs)}"`;
    const relServed = path.relative(ROOT_DIR, targetPath);
    const cacheControl = getCacheControl(relServed);

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, {
        ETag: etag,
        'Cache-Control': cacheControl,
        Vary: 'Accept-Encoding'
      });
      res.end();
      return;
    }

    const rawBody = await fs.readFile(targetPath);
    const encoding =
      COMPRESSIBLE_EXTS.has(ext) && rawBody.byteLength > 512
        ? selectEncoding(req.headers['accept-encoding'])
        : null;
    const body = encoding
      ? await getCompressedBody(targetPath, stat, rawBody, encoding)
      : rawBody;

    const headers = {
      'Content-Type': contentType,
      'Content-Length': body.byteLength,
      ETag: etag,
      'Cache-Control': cacheControl,
      Vary: 'Accept-Encoding'
    };
    if (encoding) {
      headers['Content-Encoding'] = encoding;
    }

    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(body);
  } catch (err) {
    if (err instanceof URIError) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
}

const server = http.createServer(handleRequest);
const tlsCreds = ensureSelfSignedCert(lanIps);
const httpsServer = tlsCreds ? https.createServer(tlsCreds, handleRequest) : null;

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (tunnelChild) {
    try {
      tunnelChild.kill();
    } catch {
      // Ignore tunnel stop errors.
    }
    tunnelChild = null;
  }
  server.closeAllConnections?.();
  httpsServer?.closeAllConnections?.();
  let remaining = httpsServer ? 2 : 1;
  const done = () => {
    remaining -= 1;
    if (remaining <= 0) process.exit(0);
  };
  server.close(done);
  if (httpsServer) {
    httpsServer.close(done);
  }
  setTimeout(() => process.exit(0), 200).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, HOST, () => {
  console.log(`Static test server listening on http://127.0.0.1:${PORT}`);
  if (primaryLanIp) {
    console.log(`Mobile Wi-Fi (HTTP - Stages 1-3): http://${primaryLanIp}:${PORT}`);
  }
  startPublicTunnel();
});

if (httpsServer) {
  httpsServer.on('error', () => {
    activeHttpsPort = null;
  });
  httpsServer.listen(HTTPS_PORT, HOST, () => {
    activeHttpsPort = HTTPS_PORT;
    if (primaryLanIp) {
      console.log(`Mobile Wi-Fi (HTTPS - Camera/Mic ready): https://${primaryLanIp}:${HTTPS_PORT}`);
    }
  });
}
