'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { ensureServer } = require('./helpers/server_manager');

const VALID_TIERS = new Set(['tier1', 'tier2', 'tier3', 'tier4', 'tier5', 'all']);

function printHelp() {
  console.log([
    'Block Tank Wars E2E Test Runner',
    '',
    'Usage:',
    '  node tests/run.js [--tier tier1|tier2|tier3|tier4|tier5|all] [--grep <pattern>] [--allow-fallback-port] [--headless=true|false]',
    '',
    'Options:',
    '  --tier <name>          Tier to execute: tier1, tier2, tier3, tier4, tier5, or all (default: all)',
    '  --grep <pattern>       Filter test names via --test-name-pattern',
    '  --allow-fallback-port  Use an ephemeral static HTTP server if port 8080 cannot be bound',
    '  --headless=true|false  Run headless Chrome in Tier 4/Tier 5 (default: true)',
    '  --help, -h             Show this help message'
  ].join('\n'));
}

function parseArgs(argv) {
  const opts = {
    tier: 'all',
    grep: null,
    allowFallbackPort: false,
    headless: true,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--allow-fallback-port') {
      opts.allowFallbackPort = true;
    } else if (arg === '--tier') {
      opts.tier = argv[++i] || '';
    } else if (arg.startsWith('--tier=')) {
      opts.tier = arg.slice('--tier='.length);
    } else if (arg === '--grep') {
      opts.grep = argv[++i] || '';
    } else if (arg.startsWith('--grep=')) {
      opts.grep = arg.slice('--grep='.length);
    } else if (arg === '--headless') {
      opts.headless = argv[++i] !== 'false';
    } else if (arg.startsWith('--headless=')) {
      opts.headless = arg.slice('--headless='.length) !== 'false';
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  if (!VALID_TIERS.has(opts.tier)) {
    throw new Error(`Invalid --tier "${opts.tier}". Expected one of: tier1, tier2, tier3, tier4, tier5, all`);
  }

  return opts;
}

function discoverTierFiles(testsDir, tier) {
  const entries = fs.readdirSync(testsDir, { withFileTypes: true });
  const fileNames = entries
    .filter((e) => e.isFile() && e.name.endsWith('.test.js'))
    .map((e) => e.name);

  const prefixes = tier === 'all'
    ? ['tier1_', 'tier2_', 'tier3_', 'tier4_', 'tier5_']
    : [`${tier}_`];

  const matched = [];
  for (const prefix of prefixes) {
    const tierMatches = fileNames
      .filter((name) => name.startsWith(prefix))
      .sort();
    for (const name of tierMatches) {
      matched.push(path.join(testsDir, name));
    }
  }
  return matched;
}

function runNodeTests(files, { grep, env }) {
  return new Promise((resolve, reject) => {
    const args = ['--experimental-websocket', '--test', '--test-concurrency=1'];
    if (grep) {
      args.push('--test-name-pattern', grep);
    }
    args.push(...files);

    const child = spawn(process.execPath, args, {
      stdio: 'inherit',
      env
    });

    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (signal) {
        resolve(1);
      } else {
        resolve(typeof code === 'number' ? code : 1);
      }
    });
  });
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    printHelp();
    process.exit(2);
  }

  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  const testsDir = __dirname;
  const rootDir = path.resolve(testsDir, '..');
  const files = discoverTierFiles(testsDir, opts.tier);

  if (files.length === 0) {
    console.error(`No test files found for tier "${opts.tier}" under ${testsDir}`);
    process.exit(1);
  }

  const needsServer = opts.tier === 'tier4' || opts.tier === 'tier5' || opts.tier === 'all';
  let serverHandle = null;

  try {
    const env = {
      ...process.env,
      BTW_HEADLESS: String(opts.headless)
    };

    if (needsServer) {
      serverHandle = await ensureServer({
        rootDir,
        allowFallbackPort: opts.allowFallbackPort
      });
      env.BTW_BASE_URL = serverHandle.baseUrl;
    }

    const exitCode = await runNodeTests(files, {
      grep: opts.grep,
      env
    });
    process.exitCode = exitCode;
  } finally {
    if (serverHandle) {
      await serverHandle.stop().catch(() => {});
    }
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err && err.stack ? err.stack : String(err));
    process.exit(1);
  });
}

module.exports = {
  parseArgs,
  discoverTierFiles
};
