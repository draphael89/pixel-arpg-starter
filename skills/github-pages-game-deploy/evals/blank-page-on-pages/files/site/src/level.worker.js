// builds a tiny seeded level off the main thread
self.onmessage = (e) => {
  let s = e.data.seed >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const boxes = [];
  for (let i = 0; i < 6; i++) boxes.push([Math.floor(rnd() * 260), Math.floor(rnd() * 140), 30 + Math.floor(rnd() * 30), 20 + Math.floor(rnd() * 20)]);
  self.postMessage({ rooms: boxes.length, boxes });
};
