// noprotect
// bubbles.js — Grawlix speech bubbles (#@$%!) over stuck vehicles.

// ---------------------------------------------------------------- grawlix bubbles
function updateBubbles(state, dt) {
  for (const b of bubbles) b.age += dt;
  bubbles = bubbles.filter((b) => b.age < 1900 && vehicles.includes(b.v));
  const rate = { JAMMED: [1600, 3200], GRIDLOCK: [350, 900] }[state];
  if (!rate || millis() < next.bubble) return;
  next.bubble = millis() + random(rate[0], rate[1]);
  const stuck = vehicles.filter((v) => v.v < 0.4 * road.s && v.px > 0 && v.px < width && v.py > 0 && v.py < height);
  if (!stuck.length) return;
  let txt = "";
  const n = floor(random(4, 8));
  for (let i = 0; i < n; i++) txt += random(GRAWLIX.split(""));
  bubbles.push({ v: random(stuck), txt, age: 0 });
}

function drawBubbles() {
  textAlign(CENTER, CENTER);
  for (const b of bubbles) {
    // top-down: (px, py) is the vehicle's centre; the bubble floats just above it; text keeps a readable size
    const v = b.v, s = max(road.s, 0.85);
    const cx = v.px;
    const cy = v.py - max(v.h, 30) / 2 - 22 * s - (b.age / 1900) * 18 * s;
    const a = b.age < 200 ? b.age / 200 : 1 - max(0, b.age - 1400) / 500;
    textSize(17 * s); textStyle(BOLD);
    const w = textWidth(b.txt) + 18 * s, h = 28 * s;
    fill(241, 237, 228, 255 * a); noStroke();
    rect(cx - w / 2, cy - h / 2, w, h, 8 * s);
    triangle(cx - 6 * s, cy + h / 2 - 1, cx + 6 * s, cy + h / 2 - 1, cx - 2 * s, cy + h / 2 + 9 * s);
    fill(20, 22, 27, 255 * a);
    text(b.txt, cx, cy + 1);
  }
  textStyle(NORMAL);
}
