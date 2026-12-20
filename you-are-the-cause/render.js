// noprotect
// render.js — Drawing: road, vehicles, HUD and the camera preview.

// ---------------------------------------------------------------- city map (static)
// Grass, sidewalks, the two roads (road_straight_a tiles), the intersection box, crosswalks, stop lines,
// lane arrows, buildings, trees and street furniture. Drawn once into roadLayer and reused every frame.
const ASPHALT = [63, 63, 63];

function frameOf(name) { return atlas.ok ? atlas.data.frames[name] : null; }

// draw a sprite; (x, y) is its top-left corner. Optional source crop as fractions (keeps the scale, no stretching).
function drawAtlas(g, name, x, y, w, h, cropW = 1, cropH = 1) {
  const f = atlas.data.frames[name];
  g.image(atlas.img, x, y, w * cropW, h * cropH, f.sx, f.sy, f.sw * cropW, f.sh * cropH);
}

// place a prop by its bottom-centre (poles, signs, shop fronts stand on that point)
function prop(g, name, x, yBottom, scale = 1) {
  const f = frameOf(name); if (!f) return 0;
  const w = f.w * road.ws * scale, h = f.h * road.ws * scale;
  drawAtlas(g, name, x - w / 2, yBottom - h, w, h);
  return w;
}

// draw the inside of a tile, leaving out its outline so repeated tiles join without seams
// (ix, iy = how many source pixels to leave out on each side). Returns the drawn size.
function drawInner(g, name, x, y, scale, ix, iy) {
  const f = atlas.data.frames[name];
  const kx = f.sw / f.w, ky = f.sh / f.h;           // atlas px per game px
  const w = (f.w - 2 * ix) * scale, h = (f.h - 2 * iy) * scale;
  g.image(atlas.img, x, y, w, h, f.sx + ix * kx, f.sy + iy * ky, f.sw - 2 * ix * kx, f.sh - 2 * iy * ky);
  return { w, h };
}
const ROAD_INSET = 2;   // tile outline columns left out between road tiles

function roadTile(g, x, y, rot) {
  // one road_straight_a tile; its top curb faces the outside of the road
  g.push(); g.translate(x, y); g.rotate(rot);
  drawInner(g, ROAD_TILE.name, 0, 0, road.ws, ROAD_INSET, 0);
  g.pop();
}

function buildRoadLayer() {
  const g = createGraphics(width, height);
  g.background(COLORS.bg);
  g.noStroke();
  const ws = road.ws, R = road.R, cx = road.cx, cy = road.cy, SW = road.sidewalk, cw = road.crosswalk;
  const tw = road.tileW - 2 * ROAD_INSET * road.ws, th = road.tileH;
  if (!atlas.ok) {
    g.fill(...ASPHALT);
    g.rect(0, cy - R, width, 2 * R); g.rect(cx - R, 0, 2 * R, height);
    return g;
  }
  // 1. grass everywhere
  const gr = frameOf("ground_grass"), gi = 6;           // leave out the tile's outline: no grid lines in the grass
  const gw = (gr.w - 2 * gi) * ws, gh = (gr.h - 2 * gi) * ws;
  for (let y = 0; y < height; y += gh - 1) {
    for (let x = 0; x < width; x += gw - 1) {
      drawInner(g, "ground_grass", x, y, ws, gi, gi);
    }
  }
  // 2. sidewalks along both roads (concrete tiles, cropped to the sidewalk width, never stretched)
  const cc = frameOf("ground_concrete"), cW = cc.w * ws, cH = cc.h * ws;
  for (let x = 0; x < width; x += cW) {
    drawAtlas(g, "ground_concrete", x, cy - R - SW, cW, cH, 1, SW / cH);
    drawAtlas(g, "ground_concrete", x, cy + R, cW, cH, 1, SW / cH);
  }
  for (let y = 0; y < height; y += cH) {
    drawAtlas(g, "ground_concrete", cx - R - SW, y, cW, cH, SW / cW, 1);
    drawAtlas(g, "ground_concrete", cx + R, y, cW, cH, SW / cW, 1);
  }
  // 3. the four road arms: two tiles per arm (one per direction), laid from the box edge outwards
  for (let x = cx - R - tw; x > -tw; x -= tw) { roadTile(g, x, cy - R, 0); roadTile(g, x + tw, cy + R, PI); }
  for (let x = cx + R; x < width; x += tw) { roadTile(g, x, cy - R, 0); roadTile(g, x + tw, cy + R, PI); }
  for (let y = cy - R - tw; y > -tw; y -= tw) { roadTile(g, cx - R, y + tw, -HALF_PI); roadTile(g, cx + R, y, HALF_PI); }
  for (let y = cy + R; y < height; y += tw) { roadTile(g, cx - R, y + tw, -HALF_PI); roadTile(g, cx + R, y, HALF_PI); }
  // 4. the intersection box
  g.fill(...ASPHALT); g.rect(cx - R, cy - R, 2 * R, 2 * R);
  // 5. crosswalks, stop lines and lane arrows on each arm
  for (const dir of ["E", "W", "S", "N"]) drawApproachMarkings(g, dir);
  // 6. buildings, trees and street furniture around the corners
  decorate(g);
  return g;
}

// markings for traffic arriving from one direction (dir = the way it drives)
function drawApproachMarkings(g, dir) {
  const ws = road.ws, R = road.R, cw = road.crosswalk;
  const d = DIRS[dir], r = rightOf(d);
  g.push();
  g.translate(road.cx, road.cy);
  g.rotate(atan2(d.y, d.x));            // local +x = driving direction, local +y = right-hand side
  // zebra crossing across the whole road, just before the box
  g.noStroke(); g.fill(238, 238, 232, 235);
  const x0 = -R - cw;
  for (let y = -R + 10 * ws; y < R - 14 * ws; y += 15 * ws) g.rect(x0, y, cw, 8 * ws);
  // stop line across my two lanes only
  g.fill(240, 240, 235);
  g.rect(x0 - 7 * ws, 2 * ws, 4 * ws, R - 10 * ws);
  // lane arrows: inner lane straight + left, outer lane straight + right
  g.stroke(240, 240, 235, 210); g.strokeWeight(3.2 * ws); g.noFill();
  const ax = x0 - 120 * ws;
  laneArrow(g, ax, LANE_OFFSET.inner * ws, -1);
  laneArrow(g, ax, LANE_OFFSET.outer * ws, 1);
  g.pop();
}

function laneArrow(g, x, y, turn) {
  const ws = road.ws, L = 46 * ws;
  g.line(x - L / 2, y, x + L / 2, y);                       // shaft
  g.line(x + L / 2, y, x + L / 2 - 9 * ws, y - 6 * ws);     // straight head
  g.line(x + L / 2, y, x + L / 2 - 9 * ws, y + 6 * ws);
  const bx = x - 4 * ws, by = y + turn * 14 * ws;           // the turn branch
  g.line(x - 10 * ws, y, bx, by);
  g.line(bx, by, bx - 7 * ws, by - turn * 3 * ws);
  g.line(bx, by, bx + 3 * ws, by - turn * 7 * ws);
}

// buildings, trees and furniture. Everything is placed relative to the roads so it never sits on them.
function decorate(g) {
  const ws = road.ws, R = road.R, cx = road.cx, cy = road.cy, SW = road.sidewalk, cw = road.crosswalk;
  const north = cy - R - SW, south = cy + R + SW, west = cx - R - SW, east = cx + R + SW;
  const gap = 14 * ws;
  // north side of the horizontal road: shop fronts facing the road, trees between them
  let x = west - 8 * ws;
  for (const n of ["cafe", "tree_a", "market", "tree_c", "shop_restaurant", "tree_b", "building_b"]) {
    const f = frameOf(n); const w = f.w * ws;
    if (x - w < 6) break;
    if (n.startsWith("tree")) prop(g, n, x - w / 2, north + 6 * ws, 1); else prop(g, n, x - w / 2, north - 2 * ws);
    x -= w + gap;
  }
  x = east + 8 * ws;
  for (const n of ["shop_bakery", "tree_d", "shop_red", "tree_a", "gas_station"]) {
    const f = frameOf(n); const w = f.w * ws;
    if (x + w > width - 6) break;
    if (n.startsWith("tree")) prop(g, n, x + w / 2, north + 6 * ws, 1); else prop(g, n, x + w / 2, north - 2 * ws);
    x += w + gap;
  }
  // south side: rooftops, a small park with trees and benches
  x = west - 8 * ws;
  for (const n of ["building_a", "tree_pink", "building_rooftop_cafe", "tree_b", "building_solar"]) {
    const f = frameOf(n); const w = f.w * ws, h = f.h * ws;
    if (x - w < 6) break;
    prop(g, n, x - w / 2, south + 8 * ws + h);
    x -= w + gap;
  }
  x = east + 10 * ws;
  for (const n of ["tree_c", "bush_flowers_a", "tree_a", "hedge", "tree_d", "bush_round", "building_c"]) {
    const f = frameOf(n); const w = f.w * ws, h = f.h * ws;
    if (x + w > width - 6) break;
    prop(g, n, x + w / 2, south + 8 * ws + h + (n.startsWith("tree") ? 10 * ws : 0));
    x += w + gap;
  }
  // west and east of the vertical road: trees along the grass
  for (let y = 0; y < height; y += 170 * ws) {
    if (abs(y - cy) < R + SW + 90 * ws) continue;
    prop(g, "bush_round", west - 30 * ws, y + 30 * ws);
    prop(g, "bush_flowers_b", east + 30 * ws, y + 30 * ws);
  }
  // street furniture on the sidewalks
  for (let x2 = 40 * ws; x2 < width; x2 += 230 * ws) {
    if (abs(x2 - cx) < R + SW + cw + 40 * ws) continue;
    prop(g, "lamp_single", x2, north + SW * 0.45);
    prop(g, "lamp_single", x2 + 110 * ws, south - SW * 0.2);
  }
  prop(g, "bench_a", west - 120 * ws, south - SW * 0.2);
  prop(g, "bin_recycle", west - 160 * ws, south - SW * 0.2);
  prop(g, "bus_stop", east + 170 * ws, south - SW * 0.15);
  prop(g, "bicycle_a", west - 70 * ws, north + SW * 0.4);
  prop(g, "bench_b", east + 300 * ws, north + SW * 0.45);
  // traffic-light props and signs at the corners, on the right-hand side of each approach
  prop(g, "traffic_light", cx - R - cw - 16 * ws, cy + R + SW * 0.7);   // eastbound
  prop(g, "traffic_light", cx + R + cw + 16 * ws, cy - R - SW * 0.15);  // westbound
  prop(g, "traffic_light", cx - R - SW * 0.5, cy - R - cw - 10 * ws);   // southbound
  prop(g, "traffic_light", cx + R + SW * 0.5, cy + R + cw + 60 * ws);   // northbound
  prop(g, "sign_crosswalk", cx - R - cw - 46 * ws, cy - R - SW * 0.15);
  prop(g, "sign_speed_50", cx + R + cw + 50 * ws, cy + R + SW * 0.7);
}

// where each approach's working signal head sits (on the sidewalk next to its stop line)
function signalSpot(dir) {
  const R = road.R, cw = road.crosswalk, SW = road.sidewalk, ws = road.ws;
  const d = DIRS[dir], r = rightOf(d);
  const back = R + cw + 10 * ws, side = R + SW * 0.5;
  return { x: road.cx - d.x * back + r.x * side, y: road.cy - d.y * back + r.y * side, d };
}

// the working state of the traffic lights, seen from above: a small housing with red / yellow / green
function drawSignals() {
  const ws = road.ws;
  for (const dir of ["E", "W", "S", "N"]) {
    const p = signalSpot(dir), state = lightFor(dir);
    push(); translate(p.x, p.y); rotate(atan2(p.d.y, p.d.x) + HALF_PI);
    noStroke(); fill(20, 22, 27, 235); rect(-9 * ws, -24 * ws, 18 * ws, 48 * ws, 6 * ws);
    const cols = { red: [232, 69, 44], yellow: [242, 177, 52], green: [46, 204, 113] };
    ["red", "yellow", "green"].forEach((c, i) => {
      const on = c === state, col = cols[c];
      if (on) { fill(col[0], col[1], col[2], 80); circle(0, (-14 + i * 14) * ws, 22 * ws); }
      fill(col[0], col[1], col[2], on ? 255 : 55); circle(0, (-14 + i * 14) * ws, 10 * ws);
    });
    pop();
  }
}

function drawRoad() {
  if (!roadLayer || roadLayer.width !== width || roadLayer.height !== height) roadLayer = buildRoadLayer();
  image(roadLayer, 0, 0, width, height);
  drawSignals();
  // exits closed (JAMMED stop-and-go / GRIDLOCK): a red line across the outgoing lanes at each screen edge
  if (!block.open) {
    stroke(COLORS.red); strokeWeight(max(3, 6 * road.ws));
    const R = road.R, e = 20 * road.ws;
    line(width - e, road.cy + 4, width - e, road.cy + R - 6);   // eastbound out
    line(e, road.cy - R + 6, e, road.cy - 4);                   // westbound out
    line(road.cx - R + 6, height - e, road.cx - 4, height - e); // southbound out
    line(road.cx + 4, e, road.cx + R - 6, e);                   // northbound out
  }
  noStroke();
}

// ---------------------------------------------------------------- vehicles (top-down)
// Sprites face up on the sheet; the whole vehicle (with its driver) is turned to face where it is driving.
function drawVehicle(v) {
  const f = spriteFrame(v.sprite);
  push();
  translate(v.px, v.py);
  rotate(v.ang + HALF_PI);
  const w = v.h, h = v.len;   // in the sprite's own frame: width across, height along (front = -h/2)
  noStroke();
  if (f) {
    imageMode(CENTER);
    image(atlas.img, 0, 0, w, h, f.sx, f.sy, f.sw, f.sh);
    imageMode(CORNER);
  } else {
    fill(v.paint); rect(-w / 2, -h / 2, w, h, w * 0.3);
    fill("#A9BCD0"); rect(-w * 0.35, -h * 0.3, w * 0.7, h * 0.16, 3);
  }
  if (v.reversing) {
    // reversing lights: two small white lamps at the back
    const rx = w * 0.3, ry = h / 2 - max(2, h * 0.03);
    fill(255, 255, 240, 60); circle(-rx, ry, w * 0.3); circle(rx, ry, w * 0.3);
    fill(255, 255, 245, 235); circle(-rx, ry, w * 0.11); circle(rx, ry, w * 0.11);
  } else if (v.braking) {
    // brake lights: a small glow on the two rear lamps
    const rx = w * 0.3, ry = h / 2 - max(2, h * 0.03);
    fill(232, 69, 44, 55); circle(-rx, ry, w * 0.3); circle(rx, ry, w * 0.3);
    fill(255, 90, 60, 230); circle(-rx, ry, w * 0.11); circle(rx, ry, w * 0.11);
  }
  pop();
}

// ---------------------------------------------------------------- v1 side view (kept for reference, not drawn in the top-down view)
function wheel(x, y, r, a) {
  fill("#111216"); circle(x, y, r * 2);
  fill("#8A8F99"); circle(x, y, r * 1.1);
  stroke("#3A3F4A"); strokeWeight(max(1, r * 0.12));
  for (let i = 0; i < 4; i++) {
    const t = a + (i * PI) / 2;
    line(x, y, x + cos(t) * r * 0.5, y + sin(t) * r * 0.5);
  }
  noStroke();
}

function carLights(L, yTail, yHead, braking, s) {
  fill(braking ? COLORS.red : "#7A2E2A");
  rect(0, yTail, 5 * s, 8 * s, 2 * s);
  if (braking) { fill(232, 69, 44, 60); circle(2 * s, yTail + 4 * s, 22 * s); }
  fill("#F6EBC0");
  rect(L - 5 * s, yHead, 5 * s, 7 * s, 2 * s);
}

function drawVehicleSideView(v) {
  const s = road.s, L = v.len, H = v.h, by = laneBase(v.lane);
  push();
  if (v.dir === 1) translate(v.x - L, by);
  else { translate(v.x + L, by); scale(-1, 1); }
  noStroke();
  const glass = "#A9BCD0";
  switch (v.type) {
    case "smallcar":
    case "car":
    case "taxi": {
      const r = 11 * s;
      fill(v.paint);
      rect(0, -H * 0.62, L, H * 0.42, 6 * s);
      rect(L * 0.2, -H, L * 0.52, H * 0.44, 8 * s, 10 * s, 0, 0);
      fill(glass);
      rect(L * 0.25, -H * 0.92, L * 0.2, H * 0.3, 3 * s);
      rect(L * 0.48, -H * 0.92, L * 0.2, H * 0.3, 3 * s);
      if (v.type === "taxi") {
        fill("#14161B"); rect(L * 0.38, -H * 1.12, L * 0.2, H * 0.14, 2 * s);
        fill(COLORS.amber); textSize(7 * s); textAlign(CENTER, CENTER); text("TAXI", L * 0.48, -H * 1.05);
      }
      carLights(L, -H * 0.58, -H * 0.56, v.braking, s);
      wheel(L * 0.2, -r * 0.6, r, v.wheel); wheel(L * 0.8, -r * 0.6, r, v.wheel);
      break;
    }
    case "pickup": {
      const r = 12 * s;
      fill(v.paint);
      rect(0, -H * 0.62, L, H * 0.42, 5 * s);
      rect(L * 0.5, -H, L * 0.3, H * 0.44, 8 * s, 10 * s, 0, 0);
      rect(0, -H * 0.78, L * 0.46, H * 0.18, 2 * s);
      fill(glass); rect(L * 0.55, -H * 0.92, L * 0.2, H * 0.3, 3 * s);
      carLights(L, -H * 0.58, -H * 0.56, v.braking, s);
      wheel(L * 0.18, -r * 0.6, r, v.wheel); wheel(L * 0.8, -r * 0.6, r, v.wheel);
      break;
    }
    case "monster": {
      const r = 26 * s;
      fill("#2A2D35"); rect(L * 0.2, -H * 0.56, L * 0.6, 8 * s);
      fill(v.paint);
      rect(L * 0.05, -H * 0.86, L * 0.9, H * 0.26, 6 * s);
      rect(L * 0.3, -H, L * 0.4, H * 0.18, 8 * s, 8 * s, 0, 0);
      fill(glass); rect(L * 0.36, -H * 0.97, L * 0.28, H * 0.12, 3 * s);
      carLights(L * 0.95, -H * 0.8, -H * 0.8, v.braking, s);
      wheel(L * 0.22, -r, r, v.wheel); wheel(L * 0.78, -r, r, v.wheel);
      break;
    }
    case "bus": {
      const r = 13 * s;
      fill(v.busPaint);
      rect(0, -H, L, H * 0.86, 10 * s);
      fill(glass);
      for (let wx = L * 0.08; wx < L * 0.82; wx += L * 0.12) rect(wx, -H * 0.9, L * 0.09, H * 0.32, 3 * s);
      rect(L * 0.88, -H * 0.9, L * 0.1, H * 0.5, 3 * s);
      carLights(L, -H * 0.4, -H * 0.36, v.braking, s);
      wheel(L * 0.17, -r * 0.6, r, v.wheel); wheel(L * 0.8, -r * 0.6, r, v.wheel);
      break;
    }
    case "truck": {
      const r = 13 * s;
      fill("#D9D4C7"); rect(0, -H, L * 0.74, H * 0.84, 4 * s);
      fill("#2A2D35"); rect(0, -H * 0.18, L * 0.8, 6 * s);
      fill(v.paint); rect(L * 0.77, -H * 0.8, L * 0.23, H * 0.64, 8 * s, 10 * s, 0, 0);
      fill(glass); rect(L * 0.86, -H * 0.74, L * 0.12, H * 0.24, 3 * s);
      carLights(L, -H * 0.36, -H * 0.34, v.braking, s);
      wheel(L * 0.1, -r * 0.6, r, v.wheel); wheel(L * 0.2, -r * 0.6, r, v.wheel);
      wheel(L * 0.62, -r * 0.6, r, v.wheel); wheel(L * 0.9, -r * 0.6, r, v.wheel);
      break;
    }
    case "scooter": {
      // step-through scooter: small wheels, front shield, flat floorboard, rounded rear, upright rider
      const r = 7.5 * s;
      fill(v.paint);
      rect(L * 0.08, -r * 2.3, L * 0.42, r * 1.5, 10 * s, 4 * s, 3 * s, 8 * s);   // rear body over the back wheel
      rect(L * 0.42, -r * 1.25, L * 0.3, r * 0.45, 2 * s);                          // floorboard
      quad(L * 0.7, -r * 1.2, L * 0.82, -r * 1.2, L * 0.86, -H * 0.62, L * 0.74, -H * 0.66); // front shield
      stroke("#2A2D35"); strokeWeight(2.2 * s);
      line(L * 0.8, -H * 0.66, L * 0.76, -H * 0.8);                                 // handlebar stem
      line(L * 0.7, -H * 0.8, L * 0.82, -H * 0.8);
      noStroke();
      fill("#1A1B1F"); rect(L * 0.14, -r * 2.6, L * 0.3, r * 0.45, 3 * s);           // seat
      // upright rider
      fill("#2E323B"); rect(L * 0.24, -H * 0.86, L * 0.18, H * 0.44, 5 * s);
      stroke("#2E323B"); strokeWeight(5 * s); line(L * 0.36, -H * 0.72, L * 0.72, -H * 0.78); noStroke();
      fill(COLORS.cream); circle(L * 0.34, -H * 0.94, 12 * s);
      fill(v.paint); arc(L * 0.34, -H * 0.95, 13 * s, 13 * s, PI, TWO_PI);          // helmet
      carLights(L * 0.88, -r * 2, -H * 0.6, v.braking, s);
      wheel(L * 0.2, -r, r, v.wheel); wheel(L * 0.8, -r, r, v.wheel);
      break;
    }
    case "motorbike": {
      // sport bike: big wheels, fuel tank, raked fork, exhaust, rider leaning forward
      const r = 11 * s;
      stroke("#2A2D35"); strokeWeight(3 * s);
      line(L * 0.2, -r, L * 0.5, -r * 1.7);                                          // swingarm
      line(L * 0.84, -r, L * 0.72, -H * 0.62);                                       // raked fork
      noStroke();
      fill("#3A3F4A"); rect(L * 0.38, -r * 2.1, L * 0.2, r * 0.9, 3 * s);            // engine
      fill("#8A8F99"); rect(L * 0.12, -r * 1.35, L * 0.3, 3.5 * s, 2 * s);           // exhaust
      fill(v.paint);
      quad(L * 0.4, -r * 2.1, L * 0.68, -r * 2.1, L * 0.74, -H * 0.6, L * 0.46, -H * 0.64); // fuel tank
      quad(L * 0.7, -H * 0.56, L * 0.84, -H * 0.5, L * 0.8, -H * 0.72, L * 0.7, -H * 0.7);  // front fairing
      fill("#1A1B1F"); quad(L * 0.16, -H * 0.62, L * 0.44, -H * 0.62, L * 0.42, -H * 0.56, L * 0.14, -H * 0.56); // seat
      // rider leaning forward
      fill("#2E323B");
      quad(L * 0.26, -H * 0.6, L * 0.42, -H * 0.6, L * 0.62, -H * 0.86, L * 0.46, -H * 0.94);
      fill(COLORS.cream); circle(L * 0.62, -H * 0.98, 12 * s);
      fill(v.paint); arc(L * 0.62, -H * 0.99, 13 * s, 13 * s, PI, TWO_PI);
      carLights(L * 0.84, -H * 0.6, -H * 0.62, v.braking, s);
      wheel(L * 0.17, -r, r, v.wheel); wheel(L * 0.85, -r, r, v.wheel);
      break;
    }
  }
  pop();
}

// ---------------------------------------------------------------- HUD + camera preview
function drawHud(state) {
  const s = min(width, height) / 900;
  textAlign(LEFT, TOP); noStroke();
  fill(20, 22, 27, 215); rect(20 * s, 20 * s, 680 * s, 180 * s, 14 * s);   // panel so the text reads over the map
  textStyle(BOLD); textSize(54 * s);
  let x = 40 * s;
  const y = 36 * s;
  fill(COLORS.cream); text("YOU ", x, y); x += textWidth("YOU ");
  fill(COLORS.grey); text("ARE THE ", x, y); x += textWidth("ARE THE ");
  fill(COLORS.red); text("CAUSE", x, y);
  textStyle(NORMAL); textSize(20 * s);
  const stateCol = { FLOWING: COLORS.cream, BUSY: COLORS.amber, JAMMED: COLORS.red, GRIDLOCK: COLORS.red }[state];
  fill(stateCol);
  text(state, 40 * s, 110 * s);
  fill(COLORS.grey);
  const mode = manual !== null ? " (manual)" : "";
  text(`PEOPLE ${people}${mode}   ·   VEHICLES ${vehicles.length}`, 40 * s, 140 * s);
  const snd = !audio.started ? "SOUND: click the screen" : !audio.on ? "SOUND: off (M)" : audio.ctx.state === "running" ? `SOUND: on · ${audio.loaded || 0} recordings` : "SOUND: blocked — click again";
  text(snd, 40 * s, 168 * s);
}

function drawPreview() {
  if (!video || !video.width) return;
  const w = min(260, width * 0.22), h = (w * video.height) / video.width;
  const x0 = width - w - 24, y0 = 24;
  push();
  translate(x0 + w, y0); scale(-1, 1); // mirror
  tint(255, 190); image(video, 0, 0, w, h); noTint();
  const sx = w / video.width, sy = h / video.height;
  let i = 0;
  for (const p of poses) {
    const pts = p.keypoints.filter((k) => k.confidence > 0.3);
    if (pts.length < CONFIG.minKeypoints) continue;
    i++;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const k of pts) { x1 = min(x1, k.x); y1 = min(y1, k.y); x2 = max(x2, k.x); y2 = max(y2, k.y); }
    x1 *= sx; x2 *= sx; y1 *= sy; y2 *= sy;
    const c = 10;
    stroke(COLORS.amber); strokeWeight(2.5); noFill();
    line(x1, y1, x1 + c, y1); line(x1, y1, x1, y1 + c);
    line(x2, y1, x2 - c, y1); line(x2, y1, x2, y1 + c);
    line(x1, y2, x1 + c, y2); line(x1, y2, x1, y2 - c);
    line(x2, y2, x2 - c, y2); line(x2, y2, x2, y2 - c);
    push(); translate(x2, y1 - 4); scale(-1, 1);
    noStroke(); fill(COLORS.amber); textSize(10); textAlign(LEFT, BOTTOM);
    text("PERSON " + nf(i, 2), 0, 0);
    pop();
  }
  pop();
}

function drawSoundHint() {
  const s = min(width, height) / 900;
  textAlign(RIGHT, BOTTOM); textSize(14 * s); fill(COLORS.grey); noStroke();
  text("click to start sound", width - 24, height - 14);
}
