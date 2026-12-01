export function drawLevel(canvas, level, shader) {
  const g = canvas.getContext('2d');
  g.fillStyle = '#16141f'; g.fillRect(0, 0, canvas.width, canvas.height);
  for (const r of level.boxes) { g.fillStyle = '#3b3b50'; g.fillRect(r[0], r[1], r[2], r[3]); }
  g.fillStyle = shader.includes('glow') ? '#f29b38' : '#555'; g.fillRect(150, 80, 10, 10);
}
