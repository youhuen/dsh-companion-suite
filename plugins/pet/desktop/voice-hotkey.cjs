const { spawn } = require('node:child_process');
const { join, win32 } = require('node:path');

// A tiny read-only global listener for the left Alt key. It lets the desktop
// pet own its legacy press-to-talk shortcut without requiring DSH in front.
exports.createVoiceHotkey = ({ platform = process.platform, env = process.env, start = spawn, onChange = () => {}, onStatus = () => {} } = {}) => {
  let child, enabled = false, armed = false, status = 'disabled', pending = '';
  const setStatus = next => { if (status !== next) { status = next; onStatus(status); } };
  const stop = reason => {
    const old = child; child = undefined; armed = false; pending = '';
    enabled = false;
    setStatus(reason);
    old?.kill();
  };
  function begin() {
    if (enabled) return status;
    enabled = true;
    if (platform !== 'win32') { setStatus('unsupported-platform'); return status; }
    if (!env.SystemRoot || !win32.isAbsolute(env.SystemRoot)) { setStatus('missing-dependency'); return status; }
    const command = win32.join(env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const source = join(__dirname, 'voice-hotkey-win.cs').replace(/'/g, "''");
    const args = ['-NoLogo', '-NoProfile', '-STA', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', `$ErrorActionPreference='Stop'; try { Add-Type -Path '${source}' -ReferencedAssemblies 'System.Windows.Forms'; [VoiceHotkey]::Run() } catch { [Console]::Out.WriteLine('error ' + $_.Exception.Message); exit 1 }`];
    setStatus('starting');
    let next;
    try { next = start(command, args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); }
    catch (error) { enabled = false; setStatus(error.code === 'ENOENT' ? 'missing-dependency' : 'failed'); return status; }
    child = next;
    next.stdout.on('data', bytes => {
      if (child !== next) return;
      pending += bytes.toString();
      if (pending.length > 4096) { stop('protocol-error'); return; }
      let index;
      while ((index = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, index).replace(/\r$/, ''); pending = pending.slice(index + 1);
        if (line === 'ready') { armed = true; setStatus('ready'); }
        else if (line === 'down' || line === 'up') { if (armed) onChange(line); }
        else if (line.startsWith('error ')) { stop('failed'); return; }
      }
    });
    next.on('error', error => { if (child === next) { enabled = false; stop(error.code === 'ENOENT' ? 'missing-dependency' : 'failed'); } });
    next.on('exit', () => { if (child === next) { enabled = false; stop('failed'); } });
    return status;
  }
  return { start: begin, stop, status: () => status };
};
