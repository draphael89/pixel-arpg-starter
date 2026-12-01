// Boots the game: loads the glow shader source, starts the level worker, then draws.
import { drawLevel } from '/src/draw.js';

const status = document.getElementById('status');
const shader = await (await fetch('/_shaders/glow.frag')).text();
const worker = new Worker('/src/level.worker.js', { type: 'module' });
const level = await new Promise((resolve) => { worker.onmessage = (e) => resolve(e.data); worker.postMessage({ seed: 7 }); });
drawLevel(document.getElementById('screen'), level, shader);
status.textContent = `ready: ${level.rooms} rooms, shader ${shader.length} chars`;
window.__ready = true;
