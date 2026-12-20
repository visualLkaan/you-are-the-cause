// noprotect
// traffic.js — City block: a four-way intersection, lanes, routes (straight / left / right), traffic lights,
// vehicle creation, spawning and car-following. The people count (people.js) still decides how many vehicles
// there are and which traffic state we're in; this file decides where they drive.

// ---------------------------------------------------------------- map geometry
// Two roads cross in the middle of the screen. Each road has 2 lanes per direction, built from road_straight_a
// tiles (one tile = the 2 lanes of one direction). Right-hand traffic: every vehicle keeps to its right.
// road.ws = world scale (1 = sprites at native size; only shrinks on small windows, never enlarges).
const DIRS = {
  E: { x: 1, y: 0 }, W: { x: -1, y: 0 }, S: { x: 0, y: 1 }, N: { x: 0, y: -1 },
};
const LANE_OFFSET = { inner: 33.25, outer: 95.75 };  // lane centre from the road's centre line, px at ws = 1

function layoutRoad() {
  const T = ROAD_TILE;
  road.ws = min(1, height / (2 * T.h + 2 * 220), width / (2 * T.h + 2 * 380));
  road.R = T.h * road.ws;                            // half width of a road (one tile)
  road.tileW = T.w * road.ws;
  road.tileH = T.h * road.ws;
  road.laneH = (T.asphaltH / 2) * road.ws;           // one lane, ~62 px
  road.s = road.laneH / 110;                         // same meaning as in v1: gaps and speeds scale with it
  road.cx = round(width * 0.5);
  road.cy = round(height * 0.58);
  road.sidewalk = 49 * road.ws;
  road.crosswalk = 26 * road.ws;
  road.top = road.cy - road.R; road.bottom = road.cy + road.R;
  buildRoutes();
  buildCrossings();
  remapDetours();
  roadLayer = null;                                  // render.js redraws the map on the next frame
}

function rightOf(d) { return { x: -d.y, y: d.x }; }   // turning right (screen y points down)
function leftOf(d) { return { x: d.y, y: -d.x }; }
function dirName(d) { return Object.keys(DIRS).find((k) => DIRS[k].x === d.x && DIRS[k].y === d.y); }

// a point on the centre line of a lane: road centre + right-hand side offset
function laneLine(dName, lane) {
  const d = DIRS[dName], r = rightOf(d), off = LANE_OFFSET[lane] * road.ws;
  return { x: road.cx + r.x * off, y: road.cy + r.y * off, d };
}

// ---------------------------------------------------------------- routes
// One route per approach lane and manoeuvre: edge of screen → stop line → through the box → out to the far edge.
// Stored as a dense polyline so a vehicle only needs "how far along" (s) to know where it is and where it faces.
let routes = [];
const ENTRIES = [];   // the 8 places vehicles appear: { dir, lane }
for (const dn of ["E", "W", "S", "N"]) {
  for (const ln of ["inner", "outer"]) {
    ENTRIES.push({ dir: dn, lane: ln });
  }
}

function buildRoutes() {
  routes = [];
  const R = road.R, margin = 260 * road.ws;
  for (let e = 0; e < ENTRIES.length; e++) {
    const { dir, lane } = ENTRIES[e];
    const d = DIRS[dir], L = laneLine(dir, lane);
    const moves = lane === "inner" ? ["straight", "left"] : ["straight", "right"];
    for (const move of moves) {
      const d2 = move === "straight" ? d : move === "right" ? rightOf(d) : leftOf(d);
      const exitLane = move === "straight" ? lane : move === "right" ? "outer" : "inner";
      const L2 = laneLine(dirName(d2), exitLane);
      // where the lane meets the box edge, coming in and going out
      const A = pointOnLaneAt(L, d, -R);
      const B = pointOnLaneAt(L2, d2, R);
      const start = farPoint(A, d, -1, margin);
      const end = farPoint(B, d2, 1, margin);
      const pts = [];
      addLine(pts, start, A);
      if (move === "straight") addLine(pts, A, B);
      else addCurve(pts, A, { x: d.x !== 0 ? B.x : A.x, y: d.y !== 0 ? B.y : A.y }, B);
      addLine(pts, B, end);
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y));
      const sIn = cumAt(pts, cum, A), sOut = cumAt(pts, cum, B);
      routes.push({
        id: routes.length, entry: e, dir, lane, move, exitDir: dirName(d2), exitLane,
        pts, cum, len: cum[cum.length - 1],
        sIn, sOut, sStop: sIn - road.crosswalk - 6 * road.ws,
        sExitStop: cum[cum.length - 1] - margin - 20 * road.ws,   // just inside the screen edge on the way out
      });
    }
  }
}

// the point on a lane line where it crosses the box edge (k = -R: entering side, +R: leaving side)
function pointOnLaneAt(L, d, k) {
  return d.x !== 0 ? { x: road.cx + d.x * k, y: L.y } : { x: L.x, y: road.cy + d.y * k };
}

// from a box-edge point, out past the screen edge (sign -1: back towards where the lane comes from)
function farPoint(P, d, sign, margin) {
  if (d.x !== 0) {
    const edge = sign * d.x > 0 ? width + margin : -margin;
    return { x: edge, y: P.y };
  }
  const edge = sign * d.y > 0 ? height + margin : -margin;
  return { x: P.x, y: edge };
}

function addLine(pts, a, b) {
  const n = max(1, ceil(dist(a.x, a.y, b.x, b.y) / 6));
  for (let i = pts.length ? 1 : 0; i <= n; i++) pts.push({ x: lerp(a.x, b.x, i / n), y: lerp(a.y, b.y, i / n) });
}

function addCurve(pts, a, c, b) {
  const n = 28;
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
  }
}

function cumAt(pts, cum, P) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const dd = (pts[i].x - P.x) ** 2 + (pts[i].y - P.y) ** 2;
    if (dd < bd) { bd = dd; best = i; }
  }
  return cum[best];
}

// position + heading at distance s along a route (v.hint speeds up the search)
function routePoint(rt, s, v) {
  const cum = rt.cum;
  // binary search for the segment that holds s
  let lo = 0, hi = cum.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= s) lo = mid; else hi = mid - 1;
  }
  const i = max(0, lo);
  if (v) v.hint = i;
  const a = rt.pts[i], b = rt.pts[min(i + 1, rt.pts.length - 1)];
  const seg = max(1e-6, cum[min(i + 1, cum.length - 1)] - cum[i]);
  // before the start / past the end of the path: carry on in a straight line
  const t = i === 0 && s < 0 ? (s - cum[0]) / seg : i >= cum.length - 2 && s > cum[cum.length - 1] ? (s - cum[i]) / seg : constrain((s - cum[i]) / seg, 0, 1);
  // heading turns smoothly towards the next segment's (no jumps at the joints of the path)
  const a0 = atan2(b.y - a.y, b.x - a.x);
  const c = rt.pts[min(i + 2, rt.pts.length - 1)];
  let a1 = c === b ? a0 : atan2(c.y - b.y, c.x - b.x);
  let da = a1 - a0;
  if (da > PI) da -= TWO_PI; else if (da < -PI) da += TWO_PI;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ang: a0 + da * constrain(t, 0, 1) * 0.5 };
}

// ---------------------------------------------------------------- traffic lights
// Two groups take turns: north–south, then east–west. Green → yellow → all red.
let lights = { phase: 0, t: 0 };   // phase 0: NS green, 1: NS yellow, 2: all red, 3: EW green, 4: EW yellow, 5: all red
const LIGHT_TIMES = [8000, 2200, 1200, 8000, 2200, 1200];

function updateLights(dt) {
  lights.t += dt;
  if (lights.t > LIGHT_TIMES[lights.phase]) { lights.t = 0; lights.phase = (lights.phase + 1) % 6; }
}

function lightFor(dir) {
  const ns = dir === "N" || dir === "S";
  const p = lights.phase;
  if (ns) return p === 0 ? "green" : p === 1 ? "yellow" : "red";
  return p === 3 ? "green" : p === 4 ? "yellow" : "red";
}

// ---------------------------------------------------------------- vehicles
// A shuffled "bag": every type comes out exactly w times per round, in random order,
// so the mix stays even and the same type doesn't pile up.
let typeBag = [];
function pickType() {
  if (!typeBag.length) {
    for (const k of Object.keys(TYPES)) {
      for (let i = 0; i < TYPES[k].w; i++) {
        typeBag.push(k);
      }
    }
    typeBag = shuffle(typeBag);
  }
  return typeBag.pop();
}

function spriteFrame(name) {
  return atlas.ok && name ? atlas.data.frames[name] : null;
}

// pick a route for an entry: inner lane goes straight or left, outer lane straight or right
// long buses and trucks only go straight on: their turns are too tight for this junction
function pickRoute(entry, len) {
  const opts = routes.filter((r) => r.entry === entry && !r.detour);
  const turns = len === undefined || len <= CONFIG.longVehicle * road.ws;
  return turns && random() < CONFIG.turnShare ? opts.find((r) => r.move !== "straight") : opts.find((r) => r.move === "straight");
}

function makeVehicle(type, entry) {
  const T = TYPES[type];
  const paint = type === "taxi" ? COLORS.amber : random(CAR_PAINT);
  const sprite = random(VEHICLE_SPRITES[type] || VEHICLE_SPRITES.car);
  const f = spriteFrame(sprite);
  // len = length along the road, h = width across the lane. From the sprite (front up: its height is the length).
  const len = f ? f.h * road.ws : T.len * road.s * 0.6;
  const h = f ? f.w * road.ws : min(T.h * road.s, road.laneH * 0.8);
  const rt = pickRoute(entry, len);
  return {
    type, entry, route: rt.id, s: 0, v: 0, sprite, px: 0, py: 0, ang: 0, hint: 0,
    len, h, vmax: T.v * random(0.85, 1.15),
    paint, busPaint: random(["#2F6FDB", "#F2B134", "#E8452C", "#1FA36B"]), wheel: random(TWO_PI), braking: false, leaving: false, mood: random(),
  };
}

// where a vehicle stands at distance s: its front and rear wheels both follow the path (like a real car,
// the rear cuts the corner a little in a turn instead of swinging out), so long vehicles turn naturally
function poseAt(v, rt, s) {
  const L = v.len * 0.38;
  const f = routePoint(rt, s + L, { hint: 0 }), r = routePoint(rt, s - L, { hint: 0 });
  return { x: (f.x + r.x) / 2, y: (f.y + r.y) / 2, ang: atan2(f.y - r.y, f.x - r.x) };
}

function placeVehicle(v) {
  const p = poseAt(v, routes[v.route], v.s);
  v.px = p.x; v.py = p.y; v.ang = p.ang;
}

// vehicles still on the approach part of the same entry lane
function entryVehicles(entry) {
  return vehicles.filter((v) => v.entry === entry && v.s < routes[v.route].sIn + 2);
}

function trySpawn(entry, type) {
  const v = makeVehicle(type, entry);
  const rt = routes[v.route];
  const minGap = 18 * road.s;
  // start just off-screen; back further if the queue reaches the edge, but only so far
  const offscreen = rt.cumOff || (rt.cumOff = offscreenS(rt));
  let rear = Infinity;
  for (const o of entryVehicles(entry)) rear = min(rear, o.s - o.len / 2);
  v.s = min(offscreen, rear - minGap - v.len / 2);
  if (v.s < offscreen - v.len * 1.2) return false; // entry is blocked, wait
  v.v = v.vmax * 0.5;
  placeVehicle(v);
  // never appear on top of another vehicle (e.g. one that just backed up)
  const body = bodyOf(v, v.px, v.py, v.ang);
  if (vehicles.some((o) => sq(o.px - v.px) + sq(o.py - v.py) < sq((o.len + v.len) / 2 + 20) && rectsTouch(body, bodyOf(o, o.px, o.py, o.ang)))) return false;
  vehicles.push(v);
  return true;
}

// distance along a route at which a vehicle is just outside the screen
function offscreenS(rt) {
  for (let i = 0; i < rt.pts.length; i++) {
    const p = rt.pts[i];
    if (p.x > -40 && p.x < width + 40 && p.y > -40 && p.y < height + 40) return rt.cum[i];
  }
  return 0;
}

function balanceVehicles() {
  const want = targetVehicles();
  const active = vehicles.filter((v) => !v.leaving).length + pending.length;
  if (active < want) {
    for (let i = 0; i < want - active; i++) {
      const counts = ENTRIES.map((_, e) => vehicles.filter((v) => v.entry === e).length + pending.filter((p) => p.entry === e).length);
      const entry = counts.indexOf(Math.min(...counts));
      pending.push({ type: pickType(), entry });
    }
  } else if (active > want) {
    let extra = active - want;
    while (extra > 0 && pending.length) { pending.pop(); extra--; }
    const keep = vehicles.filter((v) => !v.leaving);
    for (let i = keep.length - 1; i >= 0 && extra > 0; i--, extra--) keep[i].leaving = true;
  }
  // spawn a few per frame; never let the waiting list grow without end
  if (pending.length > CONFIG.maxPending) pending.length = CONFIG.maxPending;
  for (let i = pending.length - 1; i >= 0; i--) {
    if (trySpawn(pending[i].entry, pending[i].type)) pending.splice(i, 1);
  }
}

// exits at the screen edges: open, stop-and-go (JAMMED), or closed (GRIDLOCK) — same as v1's stop line
function updateBlock(state, dt) {
  if (state === "GRIDLOCK") { block.open = false; return; }
  if (state === "JAMMED") {
    block.t += dt;
    const cycle = block.open ? 1400 : 3200; // short green, long red: stop-and-go
    if (block.t > cycle) { block.open = !block.open; block.t = 0; }
    return;
  }
  block.open = true; block.t = 0;
}

function speedFactor(state) {
  return { FLOWING: 1, BUSY: 0.8, JAMMED: 0.55, GRIDLOCK: 0.35 }[state];
}

// how far ahead (bumper to bumper) the nearest vehicle in front of me is, anywhere on the map
function vehicleGap(me) {
  const hx = cos(me.ang), hy = sin(me.ang);
  let gap = Infinity;
  for (const o of vehicles) {
    if (o === me) continue;
    const dx = o.px - me.px, dy = o.py - me.py;
    const along = dx * hx + dy * hy;
    if (along <= 0 || along > 260 * road.ws) continue;
    const side = abs(-dx * hy + dy * hx);
    // the other vehicle's half size seen along / across my heading
    const ca = abs(cos(o.ang - me.ang)), sa = abs(sin(o.ang - me.ang));
    const oAlong = ca * o.len / 2 + sa * o.h / 2;
    const oSide = sa * o.len / 2 + ca * o.h / 2;
    // a driver stuck for a long time inches forward: it only looks at what is right in its path
    if (side > (oSide + me.h / 2) * (me.squeeze ? 0.55 : 0.82)) continue;
    gap = min(gap, along - me.len / 2 - oAlong);
  }
  return gap;
}

// ---- bodies never overlap: every vehicle is a rectangle and a move that would make it touch
// another vehicle in front of it is not made
function corners(x, y, ang, len, w) {
  const c = cos(ang), sn = sin(ang), a = len / 2, b = w / 2;
  return [[x + c * a - sn * b, y + sn * a + c * b], [x + c * a + sn * b, y + sn * a - c * b],
          [x - c * a + sn * b, y - sn * a - c * b], [x - c * a - sn * b, y - sn * a + c * b]];
}
function rectsTouch(A, B) {
  for (const P of [A, B]) {
    for (let i = 0; i < 2; i++) {
      const ax = P[i + 1][0] - P[i][0], ay = P[i + 1][1] - P[i][1];
      const nx = -ay, ny = ax;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const q of A) { const d = q[0] * nx + q[1] * ny; a0 = min(a0, d); a1 = max(a1, d); }
      for (const q of B) { const d = q[0] * nx + q[1] * ny; b0 = min(b0, d); b1 = max(b1, d); }
      if (a1 < b0 || b1 < a0) return false;
    }
  }
  return true;
}
const BODY_GAP = 3;   // px of air kept between two bodies
function bodyOf(v, px, py, ang) {
  return corners(px, py, ang, v.len + BODY_GAP, v.h * 0.92 + BODY_GAP);
}
// would `me`, moved to (px, py, ang), touch any other vehicle? (also beside it: a long bus's
// tail swings out in a turn). No move ever makes two bodies touch, so they never overlap.
function wouldHit(me, px, py, ang, old, ignore) {
  const mine = bodyOf(me, px, py, ang), was = bodyOf(me, old.px, old.py, old.ang);
  for (const o of vehicles) {
    if (o === me || (ignore && ignore.includes(o))) continue;
    const dx = o.px - px, dy = o.py - py;
    if (dx * dx + dy * dy > sq((me.len + o.len) / 2 + 20)) continue;
    const ob = bodyOf(o, o.px, o.py, o.ang);
    if (!rectsTouch(mine, ob)) continue;
    // already touching before the move (e.g. just spawned): only moves that pull apart are allowed
    if (rectsTouch(was, ob) && dx * dx + dy * dy > sq(o.px - old.px) + sq(o.py - old.py)) continue;
    return true;
  }
  return false;
}

// ---- getting out of a knot -------------------------------------------------------------
const unknot = { t: 0 };

// a smooth path from where the vehicle stands now to the start of an exit lane, then out of the screen
function detourPath(v, exitDir, exitLane) {
  const d2 = DIRS[exitDir], B = pointOnLaneAt(laneLine(exitDir, exitLane), d2, road.R);
  const hx = cos(v.ang), hy = sin(v.ang);
  const dx = B.x - v.px, dy = B.y - v.py, D = Math.hypot(dx, dy);
  if (D < 1) return null;
  // only exits ahead of the driver or to its sides, and never back the way it came
  if ((dx * hx + dy * hy) / D < 0.15 || d2.x * hx + d2.y * hy < -0.2) return null;
  const k = D * 0.5;
  const P0 = { x: v.px, y: v.py }, C1 = { x: v.px + hx * k, y: v.py + hy * k }, C2 = { x: B.x - d2.x * k, y: B.y - d2.y * k };
  const pts = [P0], n = max(12, ceil(D / 6));
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push({
      x: u * u * u * P0.x + 3 * u * u * t * C1.x + 3 * u * t * t * C2.x + t * t * t * B.x,
      y: u * u * u * P0.y + 3 * u * u * t * C1.y + 3 * u * t * t * C2.y + t * t * t * B.y,
    });
  }
  // a path that bends too sharply for this vehicle is not one a driver would take
  for (let i = 2; i < pts.length; i++) {
    const a1 = atan2(pts[i - 1].y - pts[i - 2].y, pts[i - 1].x - pts[i - 2].x), a2 = atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    let da = abs(a2 - a1); if (da > PI) da = TWO_PI - da;
    if (da > 0.5) return null;
  }
  const curveEnd = pts.length;
  addLine(pts, B, farPoint(B, d2, 1, 260 * road.ws));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y));
  return { pts, cum, sOut: cum[curveEnd - 1] };
}

// is the whole way along this path (and one vehicle length into the exit lane) free of other vehicles?
function pathIsFree(v, path) {
  const end = path.sOut + v.len + 20 * road.ws;
  const probe = { hint: 0 };
  for (let s = 6; s <= end; s += 8) {
    const p = poseAt(v, path, s);
    const body = bodyOf(v, p.x, p.y, p.ang);   // same body size as when driving: what passes here really fits
    for (const o of vehicles) {
      if (o === v || sq(o.px - p.x) + sq(o.py - p.y) > sq((v.len + o.len) / 2 + 20)) continue;
      if (rectsTouch(body, bodyOf(o, o.px, o.py, o.ang))) return false;
    }
  }
  return true;
}

function takeDetour(v) {
  const cur = routes[v.route];
  const options = [];
  for (const ex of ["E", "W", "S", "N"]) {
    for (const ln of ["inner", "outer"]) {
      if (ex === cur.exitDir && ln === cur.exitLane) continue;
      const path = detourPath(v, ex, ln);
      if (path && pathIsFree(v, path)) options.push({ ex, ln, path });
    }
  }
  if (!options.length) return false;
  // the shortest way out feels the most natural
  options.sort((a, b) => a.path.sOut - b.path.sOut);
  const { ex, ln, path } = options[0];
  let id = routes.findIndex((r) => r.detour && r.free);
  if (id < 0) id = routes.length;
  const len = path.cum[path.cum.length - 1];
  routes[id] = {
    id, detour: true, free: false, entry: cur.entry, dir: cur.dir, lane: cur.lane,
    move: cur.move === "straight" ? "straight" : cur.move, exitDir: ex, exitLane: ln,
    pts: path.pts, cum: path.cum, len, sIn: -1e6, sOut: path.sOut, sStop: -1e6,
    sExitStop: len - 260 * road.ws - 20 * road.ws,
  };
  v.route = id; v.s = 0; v.hint = 0; v.committed = true; v.v = 0; v.exitTo = { ex, ln };
  unknot.detours = (unknot.detours || 0) + 1;
  placeVehicle(v);
  return true;
}

// is there room behind v to back up (the cars queued right behind it will back up with it)?
function canBackUp(v) {
  const chain = [];
  let c = vehicleBehind(v);
  while (c && chain.length < 12) { chain.push(c); c = vehicleBehind(c); }
  // try the first few steps back for real (the cars of the queue behind will move with it)
  const backs = (x, ignore) => {
    let prev = { px: x.px, py: x.py, ang: x.ang };
    for (let d = 2; d <= 16; d += 2) {
      const p = poseAt(x, routes[x.route], x.s - d * road.ws);
      if (wouldHit(x, p.x, p.y, p.ang, prev, ignore)) return false;
      prev = { px: p.x, py: p.y, ang: p.ang };
    }
    return true;
  };
  if (!backs(v, chain)) return false;
  // the last car of the queue needs free road behind it
  const last = chain[chain.length - 1];
  return !last || backs(last, [v, ...chain]);
}

// does backing up take b further away from c? (never back into the car you're making room for)
function backsAwayFrom(b, c) {
  const p = poseAt(b, routes[b.route], b.s - 14 * road.ws);
  return sq(p.x - c.px) + sq(p.y - c.py) > sq(b.px - c.px) + sq(b.py - c.py);
}

// how many cars stand bumper to bumper behind v (the fewer, the easier it backs up)
function chainLength(v) {
  let n = 0, c = vehicleBehind(v);
  while (c && n < 12) { n++; c = vehicleBehind(c); }
  return n;
}

// the vehicle right behind me in my lane, if it's close (same lane in, a bit further back along the road)
function vehicleBehind(v) {
  const rt = routes[v.route];
  let best = null, bd = Infinity;
  for (const o of vehicles) {
    if (o === v || o.entry !== v.entry || routes[o.route].detour) continue;
    if (rt.detour) {
      // on a detour: whoever is closest behind, by position
      const hx = cos(v.ang), hy = sin(v.ang), dx = o.px - v.px, dy = o.py - v.py, along = dx * hx + dy * hy;
      if (along >= 0 || abs(-dx * hy + dy * hx) > (o.h + v.h) * 0.6) continue;
      if (-along < bd && -along < (v.len + o.len) / 2 + 30 * road.ws) { bd = -along; best = o; }
      continue;
    }
    const gapBack = (v.s - v.len / 2) - (o.s + o.len / 2);
    if (o.s >= v.s || gapBack > 30 * road.ws) continue;
    if (v.s - o.s < bd) { bd = v.s - o.s; best = o; }
  }
  return best;
}

// which vehicles are in the way of x driving a little further along its own route?
function blockersOf(x) {
  const found = new Set();
  for (const d of [0.1, 0.5, 1.5, 3, 8, 16, 24]) {   // a few steps ahead: a long vehicle's tail can swing into someone mid-turn
    const p = poseAt(x, routes[x.route], x.s + d * road.ws);
    const body = bodyOf(x, p.x, p.y, p.ang);
    for (const o of vehicles) {
      if (o === x || found.has(o) || sq(o.px - p.x) + sq(o.py - p.y) > sq((x.len + o.len) / 2 + 30)) continue;
      if (rectsTouch(body, bodyOf(o, o.px, o.py, o.ang))) found.add(o);
    }
  }
  return [...found];
}

// back up to let the waiting car `victim` through: until it can move, or about one car length at most.
// The cars right behind back up with it (otherwise there's no room), as real drivers do.
function startBackUp(v, depth, victim, leader) {
  v.backing = (v.len + 20 * road.ws) * 1.2;       // most it will back up
  v.backWait = 4000;                              // how long it waits for the car behind to make room
  v.victim = victim || null; v.backLeader = leader || null;
  if (depth === 0) unknot.backups = (unknot.backups || 0) + 1;
  if (depth >= 12) return;
  const b = vehicleBehind(v);
  if (b && !b.backing && b !== unknot.active && b !== victim) startBackUp(b, depth + 1, null, v);
}

function letThrough(c) {
  unknot.active = c; unknot.activeT = 0; c.stuck = 0; c.hold = 0; c.waitFor = null; c.backing = 0; c.reversing = false;
}

function stopBackUp(v) {
  // the car it made room for (also for the cars behind it, through their leader)
  let lead = v; while (lead.backLeader) lead = lead.backLeader;
  v.waitFor = lead.victim || lead.lastVictim || v.waitFor || null;
  if (v.victim) v.lastVictim = v.victim;
  v.backing = 0; v.reversing = false; v.hold = 400; v.stuck = 0; v.victim = null; v.backLeader = null;
}

function backUp(v, dt) {
  // a follower stops as soon as the car in front of it is done
  if (v.backLeader && !(v.backLeader.backing > 0)) { stopBackUp(v); return; }
  // done once the car it is making room for is free
  if (v.victim && !blockersOf(v.victim).includes(v)) { stopBackUp(v); return; }
  const k = dt / 16.7, step = min(v.backing, 0.7 * road.s * k);
  const old = { s: v.s, px: v.px, py: v.py, ang: v.ang, hint: v.hint };
  v.s -= step;
  placeVehicle(v);
  if (wouldHit(v, v.px, v.py, v.ang, old)) { Object.assign(v, old); v.backWait -= dt; }
  else v.backing -= step;
  v.v = 0; v.braking = false; v.reversing = true;
  if (v.backing <= 0.01 || v.backWait <= 0) stopBackUp(v);
}

// after the screen is resized the routes are rebuilt: a vehicle on a detour goes back onto the
// regular route that leaves by the same exit lane, at the same place on the way out
function remapDetours() {
  for (const v of vehicles) {
    if (v.route < routes.length && !routes[v.route].detour) continue;
    const rt = routes.find((r) => v.exitTo && r.exitDir === v.exitTo.ex && r.exitLane === v.exitTo.ln) || routes[0];
    v.route = rt.id; v.s = rt.sOut; v.hint = 0; v.backing = 0; v.reversing = false;
    placeVehicle(v);
  }
}

function boxPathClear(me, rt) {
  const standing = vehicles.filter((o) => o !== me && o.v < 0.3 * road.s && reachesBox(o));
  if (!standing.length) return true;
  const probe = { hint: 0 };
  for (let s = rt.sIn; s <= rt.sOut + me.len / 2; s += 10 * road.ws) {
    const p = poseAt(me, rt, s);
    const body = bodyOf(me, p.x, p.y, p.ang);   // same body size as when driving: what passes here really fits
    for (const o of standing) {
      if (sq(o.px - p.x) + sq(o.py - p.y) > sq((me.len + o.len) / 2 + 20)) continue;
      if (!rectsTouch(body, bodyOf(o, o.px, o.py, o.ang))) continue;
      const ort = routes[o.route];
      // it's queueing for the same exit lane, heading the same way as I will there: I'll just queue behind it
      if (ort.exitDir === rt.exitDir && ort.exitLane === rt.exitLane && abs(sin(o.ang - p.ang)) < 0.35 && cos(o.ang - p.ang) > 0) continue;
      return false;
    }
  }
  return true;
}

// any part of the vehicle in the box (a long truck leaving still has its tail in it)
function reachesBox(o) {
  const m = o.len / 2;
  return abs(o.px - road.cx) < road.R + m && abs(o.py - road.cy) < road.R + m &&
    corners(o.px, o.py, o.ang, o.len, o.h).some((q) => abs(q[0] - road.cx) < road.R && abs(q[1] - road.cy) < road.R);
}

function inBox(o) {
  return abs(o.px - road.cx) < road.R && abs(o.py - road.cy) < road.R;
}

// is there room for me on my exit lane, just past the box? (so I don't block the intersection)
function exitHasRoom(me, rt) {
  for (const o of vehicles) {
    if (o === me) continue;
    const ort = routes[o.route];
    if (ort.exitDir !== rt.exitDir || ort.exitLane !== rt.exitLane) continue;
    if (o.s < ort.sIn) continue; // still waiting to go in
    const past = o.s - ort.sOut;   // how far past the box it is
    if (past - o.len / 2 < me.len + 14 * road.ws) return false;
  }
  return true;
}

// a left turn waits while oncoming traffic is moving through the box or about to; it may go when the
// oncoming cars are standing still, or on yellow (like real drivers clearing the junction at the end of the green)
function oncomingClear(me, rt) {
  if (lightFor(rt.dir) === "yellow") return true;
  const opp = { E: "W", W: "E", N: "S", S: "N" }[rt.dir];
  for (const o of vehicles) {
    const ort = routes[o.route];
    if (ort.dir !== opp || ort.move === "left") continue;
    const inBox = o.s > ort.sIn - o.len / 2 && o.s < ort.sOut + o.len / 2;
    const coming = o.s > ort.sIn - 170 * road.ws && o.s <= ort.sIn - o.len / 2 && o.v > 0.6 * road.s;
    if (inBox || coming) return false;
  }
  return true;
}

// the distance I may still drive before I must stop at the stop line (Infinity = no need to stop)
function stopLineGap(me, rt, state) {
  const g = stopLineGapInner(me, rt, state);
  if (g !== Infinity) me.claim = 0;   // waiting at the line: no claim on the box
  return g;
}

function stopLineGapInner(me, rt, state) {
  const front = me.s + me.len / 2;
  if (front > rt.sStop + 4) { me.committed = true; return Infinity; }
  if (me.committed) return Infinity;
  const toLine = rt.sStop - front;
  const light = lightFor(rt.dir);
  // when the junction is jammed, impatient drivers push in on red too: that is what locks the middle
  const pushesIn = (state === "GRIDLOCK" && me.mood > 0.35) || (state === "JAMMED" && me.mood > 0.8);
  if (!pushesIn) {
    if (light === "red") return toLine;
    if (light === "yellow" && toLine > 38 * road.ws) return toLine;
    if (rt.move === "left" && !oncomingClear(me, rt)) return toLine;
  }
  // don't block the box: always when traffic is light; at JAMMED only some drivers, at GRIDLOCK nobody
  const keepsBoxClear = state === "FLOWING" || state === "BUSY" || (state === "JAMMED" && me.mood < 0.5);
  if (keepsBoxClear && !exitHasRoom(me, rt)) return toLine;
  // Nobody drives in while a car on a crossing path is driving through the box (or about to), and nobody drives
  // in if a car standing in the box is in its way. Queueing behind a car for the same exit is fine: in a jam the
  // middle fills up with cars waiting for their exits. Each car that goes in has a free way out past the cars
  // already standing there, so when the jam clears they leave in turn instead of knotting.
  if (unknot.active) return toLine;   // a knot is being untied: wait at the line until it's done
  if (boxTakenFor(me, rt) || !boxPathClear(me, rt)) { me.claim = 0; return toLine; }
  if (toLine < 90 * road.ws && !me.claim && vehicleGap(me) > toLine) me.claim = ++claimClock;   // "I'm going": others on crossing paths wait
  return Infinity;
}

// ---- the box is shared fairly: crossing paths take turns --------------------------------------------------
let claimClock = 0;
let crossing = [];   // crossing[i][j]: routes i and j cross inside the box (static routes only)

function lengthClass(len) { return len <= 100 * road.ws ? 0 : len <= 165 * road.ws ? 1 : 2; }
const CLASS_LEN = [100, 165, 260];

// crossing[i][j][ci][cj]: a vehicle of length class ci on route i and one of class cj on route j would touch
// somewhere in the box. Worked out with whole bodies, so a long bus cutting a corner counts as well.
function buildCrossings() {
  const sweep = (rt, c) => {
    const len = CLASS_LEN[c] * road.ws, w = 54 * road.ws, dummy = { len };
    const out = [];
    for (let s = rt.sIn - len / 2; s <= rt.sOut + len / 2; s += 14 * road.ws) {
      const p = poseAt(dummy, rt, s);
      out.push({ x: p.x, y: p.y, c: corners(p.x, p.y, p.ang, len + BODY_GAP, w + BODY_GAP) });
    }
    return out;
  };
  const sw = routes.map((rt) => [0, 1, 2].map((c) => sweep(rt, c)));
  crossing = routes.map((a, i) => routes.map((b, j) => [0, 1, 2].map((ci) => [0, 1, 2].map((cj) => {
    if (i === j || a.entry === b.entry) return false;                              // same lane in: just follow
    if (a.exitDir === b.exitDir && a.exitLane === b.exitLane) return true;         // two lanes merging into one: take turns
    const reach = sq((CLASS_LEN[ci] + CLASS_LEN[cj]) * road.ws / 2 + 40);
    for (const p of sw[i][ci]) for (const q of sw[j][cj]) {
      if (sq(p.x - q.x) + sq(p.y - q.y) < reach && rectsTouch(p.c, q.c)) return true;
    }
    return false;
  }))));
}

// is a vehicle on a crossing path in the box, or has it claimed the box before me?
function boxTakenFor(me, rt) {
  for (const o of vehicles) {
    if (o === me) continue;
    const ort = routes[o.route];
    const cross = ort.detour || rt.detour ? true : crossing[rt.id] && crossing[rt.id][ort.id][lengthClass(me.len)][lengthClass(o.len)];
    if (!cross) continue;
    const insideBox = o.committed && o.s - o.len / 2 < ort.sOut + 6 * road.ws && o.v >= 0.3 * road.s;   // driving through
    const claimedFirst = o.claim && !o.committed && (!me.claim || o.claim < me.claim);
    if (ort.detour ? inBox(o) : insideBox || claimedFirst) return true;
  }
  return false;
}

function updateVehicles(state, dt) {
  const k = dt / 16.7;
  const sf = speedFactor(state);
  unknot.t -= dt;
  for (const v of vehicles) {
    // backing up a little to free a knot: reverse lights on, slowly, never into anyone
    if (v.backing > 0) { backUp(v, dt); continue; }
    const rt = routes[v.route];
    let gap = vehicleGap(v);
    // while one driver is let out of a knot, the others in the box (and the ones who backed up) wait for it
    if (unknot.active && unknot.active !== v && (reachesBox(v) || v.waitFor === unknot.active)) gap = 0;
    if (v.waitFor && v.waitFor !== unknot.active) v.waitFor = null;
    if (v.hold > 0) { v.hold -= dt; gap = 0; }   // a short moment after backing up
    gap = min(gap, stopLineGap(v, rt, state));
    if (!block.open && !v.leaving) gap = min(gap, rt.sExitStop - (v.s + v.len / 2));
    let desired = v.vmax * sf * road.s * 1.6 * TOPDOWN_SPEED;
    if (rt.move !== "straight" && v.s > rt.sIn - 30 && v.s < rt.sOut) desired *= rt.move === "right" ? 0.5 : 0.7; // slow in the turn
    if (rt.detour && v.s < rt.sOut) desired *= 0.45;   // a driver finding another way out moves carefully
    const target = constrain((gap - 12 * road.s) / 10, 0, desired);
    const before = v.v;
    v.v = target < v.v ? lerp(v.v, target, 0.3) : lerp(v.v, target, 0.035);
    v.braking = target < before - 0.05 || (v.v < 0.05 && gap < 40 * road.s);
    if (before - v.v > 0.9 * road.s) queueBrakeSound();
    // un-sticking: a knot in the middle of the box loosens by itself, but only when traffic isn't in GRIDLOCK.
    // JAMMED keeps the knot longer, so vehicles do get stuck in the middle for a while.
    const patience = state === "GRIDLOCK" ? Infinity : state === "JAMMED" ? CONFIG.knotJammed : CONFIG.knotNormal;
    if (v.stuck > patience) v.squeeze = true;
    if (v.squeeze && v.s > rt.sOut + v.len) v.squeeze = false;
    // move, unless that would make my body touch the vehicle in front of me
    if (v.v > 0) {
      const old = { s: v.s, px: v.px, py: v.py, ang: v.ang, hint: v.hint };
      v.s += v.v * k;
      placeVehicle(v);
      if (wouldHit(v, v.px, v.py, v.ang, old)) { Object.assign(v, old); v.v = 0; v.braking = true; }
    }
    // stuck = hardly moved this frame (counted after the move, so a car blocked by a body counts too)
    v.stuck = v.v < 0.05 * road.s ? (v.stuck || 0) + dt : 0;
    v.wheel += (v.v * k) / (8 * road.s);
  }
  // FLOWING / BUSY: a knot left in the box is untied one car at a time, the way drivers wave each other through.
  // One driver is let through: if a short vehicle can take another free exit (a natural turn, never a U-turn)
  // it does; otherwise the cars standing in its way back up a little (with the cars queued right behind them).
  // While that driver goes, the other cars in the knot wait. JAMMED and GRIDLOCK keep their knots: that is the point.
  const calm = state === "FLOWING" || state === "BUSY";
  const a = unknot.active;
  if (a && (!vehicles.includes(a) || !reachesBox(a) || (unknot.activeT += dt) > 20000 || !calm)) unknot.active = null;
  if (calm && !unknot.active && unknot.t <= 0) {
    const knotted = vehicles.filter((v) => v.stuck > CONFIG.knotGiveUp && !v.backing && reachesBox(v))
      .sort((p, q) => q.stuck - p.stuck);
    for (const c of knotted) {
      const blk = blockersOf(c);
      if (blk.some((b) => b.backing)) continue;
      // just queued behind a car in its own lane: that car is the one to look at, not this one
      if (blk.some((b) => b.entry === c.entry && !routes[b.route].detour && !routes[c.route].detour)) continue;
      if (c.len < 130 * road.ws && takeDetour(c)) { letThrough(c); break; }
      if (blk.length && blk.every((b) => canBackUp(b) && backsAwayFrom(b, c))) {
        for (const b of blk) startBackUp(b, 0, c);
        letThrough(c);
        break;
      }
    }
    unknot.t = 700;
  }
  // reached the end of the route (off-screen): recycle or remove
  const want = targetVehicles();
  for (let i = vehicles.length - 1; i >= 0; i--) {
    const v = vehicles[i];
    if (v.s - v.len / 2 < routes[v.route].len) continue;
    vehicles.splice(i, 1);
    if (routes[v.route].detour) routes[v.route].free = true;   // its detour route can be used again
    const active = vehicles.filter((o) => !o.leaving).length + pending.length;
    if (!v.leaving && active < want) pending.push({ type: v.type, entry: floor(random(ENTRIES.length)) });
  }
}
