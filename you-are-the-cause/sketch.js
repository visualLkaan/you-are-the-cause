// noprotect
// sketch.js — Main file: p5 lifecycle (preload, setup, draw) and keyboard/mouse input. Loaded last.

function preload() {
  bodyPose = ml5.bodyPose("MoveNet", { modelType: "MULTIPOSE_LIGHTNING", enableSmoothing: true });
  // sprites: if either file is missing the game still runs with simple shapes
  atlas.img = loadImage(ASSETS.atlasImage, () => {}, () => { console.warn("atlas image not found:", ASSETS.atlasImage); atlas.img = null; });
  atlas.data = loadJSON(ASSETS.atlasData, () => {}, () => { console.warn("atlas data not found:", ASSETS.atlasData); atlas.data = null; });
}

function setup() {
  createCanvas(windowWidth, windowHeight);
  video = createCapture(VIDEO);
  video.size(640, 480);
  video.hide();
  bodyPose.detectStart(video, (results) => { poses = results; });
  atlas.ok = !!(atlas.img && atlas.img.width && atlas.data && atlas.data.frames);
  layoutRoad();
  textFont("Arial");
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  layoutRoad();
}

// ---------------------------------------------------------------- draw
function draw() {
  try {
    frame();
  } catch (e) {
    console.error("YOU ARE THE CAUSE error:", e && e.message, e && e.stack);
    noLoop();
  }
}

function frame() {
  const dt = min(deltaTime, 50);
  updatePeople();
  const state = trafficState();
  updateBlock(state, dt);
  updateLights(dt);
  balanceVehicles();
  updateVehicles(state, dt);
  updateSound(state);
  updateBubbles(state, dt);

  background(COLORS.bg);
  drawRoad();
  const order = [...vehicles].sort((a, b) => a.py - b.py);   // top-down: draw from top of the screen to bottom
  for (const v of order) drawVehicle(v);
  drawBubbles();
  drawHud(state);
  if (showPreview) drawPreview();
  if (!audio.started) drawSoundHint();
}

function mousePressed() { startAudio(); }
function touchStarted() { startAudio(); }

// ---------------------------------------------------------------- keys
function keyPressed() {
  startAudio();
  if (key >= "0" && key <= "6") manual = int(key);
  else if (key === "c" || key === "C") manual = null;
  else if (key === "d" || key === "D") showPreview = !showPreview;
  else if (key === "m" || key === "M") {
    audio.on = !audio.on;
    if (audio.master) audio.master.gain.value = audio.on ? 0.7 : 0;
  } else if (key === "f" || key === "F") fullscreen(!fullscreen());
}
