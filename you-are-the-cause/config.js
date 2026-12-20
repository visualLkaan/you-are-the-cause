// noprotect
// config.js — Settings: traffic thresholds, colours and vehicle types. Change numbers here, not in the other files.

// noprotect
// YOU ARE THE CAUSE
// p5.js + ml5.js (bodyPose): every person in front of the camera adds 1–3 random vehicles.
// 0 people: traffic flows · 1–2: it gets busy · 3: jam (stop-and-go) · 4+: gridlock.
//
// Keys:  0–6 = set the number of people by hand (demo without camera)
//        C   = back to camera counting      D = show/hide camera preview
//        M   = sound on/off                 F = fullscreen
// Click once anywhere to start the sound (browsers need a click before audio).
// Sounds: upload real recordings (see SOUND_FILES below). Without them a built-in horn is used and the crowd stays silent.

// ---------------------------------------------------------------- settings
const CONFIG = {
  lanes: 4,
  baseVehicles: 6,            // traffic when nobody is there
  perPersonMin: 1,            // each person adds this many vehicles…
  perPersonMax: 3,            // …up to this many (random)
  crowdExtra: [0, 4, 9, 16, 200], // extra general traffic for 0,1,2,3,4+ people (200 = fill the road)
  jamAt: 3,                   // people count where the jam starts
  gridlockAt: 4,              // people count where everything locks
  countDelay: 700,            // ms a new people count must hold before it counts
  minKeypoints: 5,            // body points needed to count someone as a person
};

const COLORS = {
  bg: "#14161B", road: "#22252D", line: "#F4F1EA", curb: "#2E323B",
  cream: "#F1EDE4", grey: "#6B7079", red: "#E8452C", amber: "#F2B134",
};
// no yellow/orange here, so only taxis are yellow
const CAR_PAINT = ["#E8452C", "#2F6FDB", "#F4F1EA", "#1FA36B", "#8B5CF6", "#D9DCE1", "#E84393", "#3FB6E0", "#C0392B", "#2ECC71", "#2B2E36", "#7A8494"];

// type: length/height in "lane units", speed, how often it is picked
const TYPES = {
  scooter:   { len: 44,  h: 52, v: 2.0, w: 3 },
  motorbike: { len: 56,  h: 54, v: 2.9, w: 3 },
  smallcar:  { len: 74,  h: 40, v: 2.4, w: 3 },
  car:       { len: 94,  h: 44, v: 2.6, w: 3 },
  taxi:      { len: 94,  h: 50, v: 2.7, w: 3 },
  pickup:    { len: 116, h: 50, v: 2.3, w: 1 },
  monster:   { len: 118, h: 86, v: 2.2, w: 1 },
  bus:       { len: 196, h: 78, v: 1.8, w: 1 },
  truck:     { len: 250, h: 86, v: 1.6, w: 1 },
};

const GRAWLIX = "#@$%&!?*‰{}<>~";

// ---------------------------------------------------------------- top-down sprites
// Files uploaded to the sketch's "assets" folder (made from the uploaded sprite sheet).
const ASSETS = { atlasImage: "assets/atlas_hd.png", atlasData: "assets/atlas_hd.json" };
// Which sprites each vehicle type can use (one is picked at random per vehicle). All face up on the sheet.
// The sheet has no monster truck, so "monster" keeps its slot in the mix but uses the green SUV.
const VEHICLE_SPRITES = {
  car:       ["car_white", "car_black", "car_silver", "car_blue", "car_red", "car_green", "car_orange", "car_purple", "car_lightblue", "suv_green"],
  smallcar:  ["sports_yellow", "sports_black", "sports_red"],
  taxi:      ["taxi"],
  pickup:    ["pickup_cargo", "van_white_a", "van_white_b"],
  monster:   ["suv_green"],
  bus:       ["bus_black", "bus_yellow", "bus_white", "bus_coach_black"],
  truck:     ["truck_box", "truck_logs", "truck_mixer", "truck_tanker", "truck_garbage", "truck_tir"],
  motorbike: ["motorbike_red", "motorbike_black", "scooter_delivery"],
  scooter:   ["escooter"],
};
// The road: road_straight_a tiles (two lanes each), one row for the left-going lanes, one for the right-going lanes.
// Drawn at their native size, never enlarged (world scale is capped at 1).
const ROAD_TILE = { name: "road_straight_a", w: 100, h: 135, asphaltTop: 8, asphaltH: 125 };
// Vehicles in the top-down view are smaller in pixels than the old side view; this keeps the same
// on-screen pace (car lengths per second) as v1.
const TOPDOWN_SPEED = 1.5;
// intersection
CONFIG.turnShare = 0.35;   // share of vehicles that turn (inner lane: left, outer lane: right); the rest go straight
CONFIG.maxPending = 60;    // waiting list for vehicles that can't enter yet (keeps memory flat in gridlock)
CONFIG.knotNormal = 2500;  // ms a stuck driver waits before inching forward through a knot (FLOWING / BUSY); it never drives through another car
CONFIG.knotJammed = 7000;  // same at JAMMED: knots in the middle last longer; at GRIDLOCK they never loosen
CONFIG.longVehicle = 130;  // px: buses and trucks longer than this go straight on (no turns)
CONFIG.knotGiveUp = 4000;  // ms a car knotted in the box (FLOWING / BUSY) waits before it takes another exit, or backs up a little
