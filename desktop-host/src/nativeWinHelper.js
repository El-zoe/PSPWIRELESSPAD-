import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const NATIVE_DIR = path.resolve(__dirname, '..', 'native');
const EXE_PATH = path.resolve(NATIVE_DIR, 'WinSendInput.exe');
const PS1_PATH = path.resolve(NATIVE_DIR, 'win-sendinput.ps1');

/**
 * Manages the persistent Win32 SendInput helper child process.
 * Strictly spawns with shell: false and accepts only pre-validated integer VK codes.
 * On non-Windows OSes, honestly reports unsupported without simulating injection.
 */
export class NativeWinSendInputBackend {
  constructor(onLog, options = {}) {
    this.kind = 'windows-sendinput';
    this.platform = process.platform;
    this.onLog = typeof onLog === 'function' ? onLog : () => {};
    this.nativeDir = path.resolve(options.nativeDir || NATIVE_DIR);
    this.exePath = path.resolve(this.nativeDir, 'WinSendInput.exe');
    this.ps1Path = path.resolve(this.nativeDir, 'win-sendinput.ps1');
    this.child = null;
    this.rl = null;
    this.ready = false;
    this.starting = false;
    this.lastError = null;
    this.backendFlavor = null; // 'exe' | 'powershell' | null
    this.startPromise = null;
    this.pendingReadyResolve = null;
    this.pendingReadyReject = null;
  }

  isPlatformSupported() {
    return this.platform === 'win32';
  }

  getInfo() {
    return {
      kind: this.kind,
      platform: this.platform,
      supported: this.isPlatformSupported(),
      flavor: this.backendFlavor,
      nativeDir: this.nativeDir,
      exeAvailable: fs.existsSync(this.exePath),
      ps1Available: fs.existsSync(this.ps1Path),
      ready: this.ready,
      starting: this.starting,
      lastError: this.lastError,
    };
  }

  async start() {
    if (!this.isPlatformSupported()) {
      this.lastError = `Native Windows SendInput is unavailable on ${this.platform}. Run desktop-host on Windows 10/11.`;
      return false;
    }

    if (this.ready && this.child) return true;
    if (this.startPromise) return this.startPromise;

    this.starting = true;
    this.lastError = null;

    this.startPromise = new Promise((resolve) => {
      const useExe = fs.existsSync(this.exePath);
      const scriptExists = fs.existsSync(this.ps1Path);

      if (!useExe && !scriptExists) {
        this.starting = false;
        this.lastError = `Native helper files are missing from ${this.nativeDir}.`;
        this.startPromise = null;
        resolve(false);
        return;
      }

      let cmd;
      let args;
      if (useExe) {
        cmd = this.exePath;
        args = [];
        this.backendFlavor = 'exe';
      } else {
        cmd = 'powershell.exe';
        args = [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          this.ps1Path,
        ];
        this.backendFlavor = 'powershell';
      }

      let settled = false;
      const finish = (ok, errMsg = null) => {
        if (settled) return;
        settled = true;
        clearTimeout(startupTimer);
        this.starting = false;
        this.startPromise = null;
        if (!ok && errMsg) {
          this.lastError = errMsg;
          this.onLog('error', errMsg);
        }
        resolve(ok);
      };

      const startupTimer = setTimeout(() => {
        this.stop();
        finish(false, 'Timed out waiting for native SendInput helper to report READY.');
      }, 10_000);

      let child;
      try {
        child = spawn(cmd, args, {
          shell: false,
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
      } catch (err) {
        finish(false, `Failed to spawn native helper: ${err.message}`);
        return;
      }

      this.child = child;
      const rl = readline.createInterface({ input: child.stdout });
      this.rl = rl;

      rl.on('line', (line) => {
        const text = line.trim();
        if (!text) return;
        if (text === 'READY') {
          this.ready = true;
          this.lastError = null;
          this.onLog('bridge', `Native Windows SendInput ready (${this.backendFlavor})`);
          finish(true);
          return;
        }
        if (text.startsWith('ERR ')) {
          this.lastError = text;
          this.onLog('error', `Native helper error: ${text}`);
        }
      });

      child.stderr.on('data', (chunk) => {
        const msg = chunk.toString('utf8').trim();
        if (msg) {
          this.lastError = msg.slice(0, 240);
          this.onLog('error', `Native helper stderr: ${this.lastError}`);
        }
      });

      child.on('error', (err) => {
        this.ready = false;
        this.child = null;
        finish(false, `Native helper process error: ${err.message}`);
      });

      child.on('exit', (code, signal) => {
        const wasReady = this.ready;
        this.ready = false;
        this.child = null;
        if (this.rl) {
          this.rl.close();
          this.rl = null;
        }
        if (!settled) {
          finish(
            false,
            `Native helper exited before READY (code ${code ?? 'null'}, signal ${signal ?? 'none'}).`
          );
        } else if (wasReady) {
          this.onLog('error', `Native helper exited unexpectedly (code ${code ?? 'null'}).`);
        }
      });
    });

    return this.startPromise;
  }

  sendKeyDown(vk, extended) {
    if (!Number.isInteger(vk) || vk < 1 || vk > 254) return false;
    return this._writeLine(`DOWN ${vk} ${extended ? 1 : 0}`);
  }

  sendKeyUp(vk, extended) {
    if (!Number.isInteger(vk) || vk < 1 || vk > 254) return false;
    return this._writeLine(`UP ${vk} ${extended ? 1 : 0}`);
  }

  releaseAll() {
    if (!this.child || !this.child.stdin || this.child.stdin.destroyed) return false;
    return this._writeLine('RELEASE_ALL');
  }

  stop() {
    if (this.child) {
      const child = this.child;
      this.ready = false;
      this.child = null;
      try {
        if (!child.stdin.destroyed) {
          child.stdin.write('QUIT\n');
          child.stdin.end();
        }
      } catch {
        // Ignore pipe errors during shutdown
      }
      setTimeout(() => {
        try {
          if (!child.killed) child.kill();
        } catch {
          // Ignore already exited
        }
      }, 250).unref?.();
    }
    if (this.rl) {
      this.rl.close();
      this.rl = null;
    }
  }

  _writeLine(line) {
    if (!this.ready || !this.child || !this.child.stdin || this.child.stdin.destroyed) {
      return false;
    }
    try {
      this.child.stdin.write(line + '\n');
      return true;
    } catch (err) {
      this.lastError = `Failed writing to native helper: ${err.message}`;
      this.onLog('error', this.lastError);
      return false;
    }
  }
}
