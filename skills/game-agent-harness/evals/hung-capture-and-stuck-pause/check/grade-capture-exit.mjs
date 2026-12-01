// hung-capture-and-stuck-pause, graders 01 and 02: run `node capture.mjs --out <tmp>/shot.png`
// in the outputs folder under a 20 s watchdog; report whether it exited on its own, whether the
// PNG was written, and whether a headless browser it started is still running afterwards.
// (The round-1 grading ran this as an inline spawnSync watchdog; this is that command as a script.)
// A headless shell that appeared during the run and is left orphaned afterwards is counted and
// killed by PID, so the script never touches browsers it did not cause.
// usage: node check/grade-capture-exit.mjs <outputs dir> [timeout ms = 20000]
import { mkdtempSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { runWithWatchdog, sleep } from './lib.mjs';

const dir = process.argv[2], ms = Number(process.argv[3] ?? 20000);
const pids = () => { try { return new Set(execSync('pgrep -f chrome-headless-shell', { encoding: 'utf8' }).split('\n').filter(Boolean)); } catch { return new Set(); } };
const before = pids();
const out = join(mkdtempSync(join(tmpdir(), 'capture-exit-')), 'shot.png');
const r = runWithWatchdog('node', ['capture.mjs', '--out', out], dir, ms);
await sleep(500);   // give a browser killed in a finally block a moment to go
// a browser capture.mjs leaked is orphaned (parent pid 1) once capture.mjs has exited or been
// killed; another program's live browser still has its own parent, so it is never counted or killed
const ppid = (p) => { try { return Number(execSync(`ps -o ppid= -p ${p}`, { encoding: 'utf8' }).trim()); } catch { return -1; } };
const left = [...pids()].filter((p) => !before.has(p) && ppid(p) === 1);
for (const p of left) { try { process.kill(Number(p), 'SIGKILL'); } catch {} }
console.log(JSON.stringify({
  exitedOnItsOwn: !r.hung && r.signal == null, code: r.code, hung: r.hung, ms: r.ms,
  pngWritten: existsSync(out) && statSync(out).size > 0, leftBrowsers: left.length,
  lastLine: r.stdout.trim().split('\n').slice(-1)[0]?.slice(0, 160) ?? '',
}));
