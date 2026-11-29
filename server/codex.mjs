import { spawn } from 'node:child_process';
import { access, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

async function executable(path) {
  try {
    await access(path, constants.X_OK);
    return path;
  } catch {
    return null;
  }
}

export async function findCodex() {
  if (process.env.CODEX_BIN) return executable(resolve(process.env.CODEX_BIN));
  const binary = process.platform === 'win32' ? 'codex.exe' : 'codex';
  for (const directory of (process.env.PATH || '').split(delimiter).filter(Boolean)) {
    const found = await executable(resolve(directory.replace(/^"|"$/g, ''), binary));
    if (found) return found;
  }
  if (!process.env.APPDATA) return null;
  const runtimes = join(process.env.APPDATA, 'Orca', 'agent-runtimes', 'codex');
  const versions = await readdir(runtimes, { withFileTypes: true }).catch(() => []);
  const directories = versions.filter(entry => entry.isDirectory() && /^\d+\.\d+\.\d+$/.test(entry.name));
  directories.sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }));
  for (const entry of directories) {
    const found = await executable(join(runtimes, entry.name, 'bin', binary));
    if (found) return found;
  }
  return null;
}

function invoke(binary, args, { cwd, input = '', timeout, captureStderr = false }) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { cwd, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks = [];
    let bytes = 0;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeout);
    const collect = chunk => {
      bytes += chunk.length;
      if (bytes <= 1024 * 1024) chunks.push(chunk);
      else child.kill('SIGKILL');
    };
    child.stdout.on('data', collect);
    if (captureStderr) child.stderr.on('data', collect);
    else child.stderr.resume();
    child.stdin.on('error', () => {});
    child.once('error', () => {
      clearTimeout(timer);
      reject(new Error('CLI_START'));
    });
    child.once('close', code => {
      clearTimeout(timer);
      if (timedOut) reject(new Error('CLI_TIMEOUT'));
      else if (code !== 0 || bytes > 1024 * 1024) reject(new Error('CLI_FAILED'));
      else resolve(Buffer.concat(chunks).toString('utf8'));
    });
    child.stdin.end(input, 'utf8');
  });
}

export function createCodex({ timeout = 180_000 } = {}) {
  return {
    async status() {
      try {
        const binary = await findCodex();
        if (binary) {
          const status = await invoke(binary, ['login', 'status'], { timeout: 5000, captureStderr: true });
          if (/Logged in using ChatGPT/i.test(status)) return { ready: true, message: 'Codex CLI подключён к ChatGPT.' };
        }
      } catch {
        // CLI diagnostics can contain local paths or credentials.
      }
      return { ready: false, message: 'Укажите Codex CLI и выполните вход через ChatGPT.' };
    },
    async run(input, schema, images = []) {
      const binary = await findCodex();
      if (!binary) throw new Error('CLI_START');
      const directory = await mkdtemp(join(tmpdir(), 'nano-prompt-'));
      try {
        const schemaPath = join(directory, 'schema.json');
        await writeFile(schemaPath, JSON.stringify(schema));
        const args = ['--ask-for-approval', 'never', 'exec', '--ignore-user-config', '--ignore-rules',
          '--disable', 'shell_tool', '--disable', 'apps', '--disable', 'hooks',
          '--sandbox', 'read-only', '--ephemeral', '--skip-git-repo-check', '--color', 'never',
          '--output-schema', schemaPath];
        for (const [index, { extension, bytes }] of images.entries()) {
          const path = join(directory, `reference-${index + 1}.${extension}`);
          await writeFile(path, bytes);
          args.push('--image', path);
        }
        const result = await invoke(binary, [...args, '-'], { cwd: directory, input, timeout });
        return JSON.parse(result);
      } finally {
        await rm(directory, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
      }
    },
  };
}
