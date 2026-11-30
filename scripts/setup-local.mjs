#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const rootDir = process.cwd();
const envPath = path.join(rootDir, '.env');
const envExamplePath = path.join(rootDir, '.env.example');
const checkOnly = process.argv.includes('--check');

function parseEnvFile(content) {
  const map = new Map();
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    map.set(key, val);
  }
  return map;
}

function ensureLocalEnvFile() {
  if (fs.existsSync(envPath)) {
    const existing = fs.readFileSync(envPath, 'utf8');
    if (existing.includes('CHANGE_ME_SESSION_SECRET_32_CHARS')) {
      const secret = crypto.randomBytes(32).toString('hex');
      const updated = existing.replace('CHANGE_ME_SESSION_SECRET_32_CHARS', secret);
      fs.writeFileSync(envPath, updated, 'utf8');
      console.log('✓ Generated fresh SESSION_SECRET inside .env');
    } else {
      console.log('✓ Found existing .env file');
    }
    return;
  }

  if (!fs.existsSync(envExamplePath)) {
    throw new Error('.env.example not found in workspace root.');
  }

  const template = fs.readFileSync(envExamplePath, 'utf8');
  const secret = crypto.randomBytes(32).toString('hex');
  const populated = template.replace('CHANGE_ME_SESSION_SECRET_32_CHARS', secret);
  fs.writeFileSync(envPath, populated, 'utf8');
  console.log('✓ Created .env from .env.example with a cryptographically random SESSION_SECRET');
}

function checkTcpPort(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = (ok, reason) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok, reason });
    };
    socket.setTimeout(timeoutMs);
    socket.on('connect', () => finish(true));
    socket.on('timeout', () => finish(false, 'connection timed out'));
    socket.on('error', (err) => finish(false, err.message));
  });
}

async function runDoctor() {
  let hasFatal = false;

  console.log('\nPlacify Local Environment Doctor\n=================================');

  const majorNode = Number(process.versions.node.split('.')[0]);
  if (majorNode >= 20) {
    console.log(`✓ Node.js v${process.versions.node} (>= 20 required)`);
  } else {
    console.error(`✗ Node.js v${process.versions.node} is too old. Upgrade to Node 20+.`);
    hasFatal = true;
  }

  const hasNodeModules = fs.existsSync(path.join(rootDir, 'node_modules'));
  if (hasNodeModules) {
    console.log('✓ Dependencies installed (node_modules present)');
  } else {
    console.warn('! node_modules missing — run `npm install` before starting');
  }

  const envVars = new Map();
  if (fs.existsSync(envPath)) {
    const parsed = parseEnvFile(fs.readFileSync(envPath, 'utf8'));
    for (const [k, v] of parsed.entries()) envVars.set(k, v);
    console.log('✓ .env file present');
  } else {
    console.log('• .env file not created yet (run `npm run setup:local` to generate one)');
  }

  const getVar = (key) => process.env[key]?.trim() || envVars.get(key)?.trim() || '';

  const databaseUrl = getVar('DATABASE_URL');
  const sqlHost = getVar('SQL_HOST');
  if (databaseUrl) {
    console.log('✓ Database Mode: External PostgreSQL via DATABASE_URL');
    try {
      const parsedUrl = new URL(databaseUrl);
      const dbHost = parsedUrl.hostname || 'localhost';
      const dbPort = Number(parsedUrl.port || 5432);
      const probe = await checkTcpPort(dbHost, dbPort);
      if (probe.ok) {
        console.log(`✓ PostgreSQL TCP reachable at ${dbHost}:${dbPort}`);
      } else {
        console.warn(
          `! PostgreSQL not reachable at ${dbHost}:${dbPort} (${probe.reason}) — start Postgres or Docker Compose before running the app`,
        );
      }
    } catch {
      console.warn('! DATABASE_URL could not be parsed as a valid URL');
    }
  } else if (sqlHost) {
    console.log(`✓ Database Mode: Cloud SQL / Host (${sqlHost})`);
  } else {
    console.log(
      '✓ Database Mode: Zero-config persistent embedded PostgreSQL (PGlite at .placify-data/pg)',
    );
    const dataDir = path.join(rootDir, '.placify-data');
    try {
      const targetToCheck = fs.existsSync(dataDir) ? dataDir : rootDir;
      fs.accessSync(targetToCheck, fs.constants.W_OK);
      console.log(`✓ Storage path writable (${path.relative(rootDir, targetToCheck) || '.'})`);
    } catch {
      console.error('✗ Workspace directory is not writable for .placify-data/pg');
      hasFatal = true;
    }
  }

  const sessionSecret = getVar('SESSION_SECRET');
  if (!sessionSecret || sessionSecret.includes('CHANGE_ME')) {
    console.warn(
      '! SESSION_SECRET is unset or placeholder (ephemeral fallback active — run `npm run setup:local`)',
    );
  } else {
    console.log('✓ SESSION_SECRET configured');
  }

  const geminiKey = getVar('GEMINI_API_KEY');
  if (!geminiKey || geminiKey === 'MY_GEMINI_API_KEY') {
    console.warn(
      '! GEMINI_API_KEY is unset — core portal works offline, Placement Guidance Bot requires a valid Gemini key',
    );
  } else {
    console.log('✓ GEMINI_API_KEY configured for Placement Guidance Bot');
  }

  const googleDisabled = getVar('VITE_ENABLE_GOOGLE_AUTH') === 'false';
  const hasFirebaseJson = fs.existsSync(path.join(rootDir, 'firebase-applet-config.json'));
  if (googleDisabled) {
    console.log('• Auth Mode: Local password + HMAC sessions only (Google Sign-In disabled)');
  } else if (hasFirebaseJson) {
    console.log('✓ Auth Mode: Local password + HMAC sessions + optional Google Sign-In');
  } else {
    console.log('✓ Auth Mode: Local password + HMAC sessions (firebase-applet-config.json omitted)');
  }

  console.log('\nNext commands:');
  console.log('  npm run db:seed   # Seed synthetic KLE Tech dataset (84 drives, 3,740 offers, @demo.placify.local accounts)');
  console.log('  npm run dev       # Start Placify at http://localhost:3000\n');

  if (hasFatal) {
    process.exitCode = 1;
  }
}

if (!checkOnly) {
  ensureLocalEnvFile();
}
await runDoctor();
