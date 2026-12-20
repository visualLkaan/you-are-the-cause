// noprotect
// state.js — Shared state that the other files read and write.

// ---------------------------------------------------------------- state
let video, bodyPose, poses = [];
let people = 0, rawCount = 0, rawSince = 0, manual = null;
let batches = [];          // one entry per person: how many vehicles they brought
let vehicles = [], pending = [];
let road = {};
let showPreview = true;
let block = { open: true, t: 0 };
let bubbles = [];
let audio = { ctx: null, master: null, rumble: null, on: true, started: false };
let next = { horn: 0, shout: 0, bubble: 0, brake: 0 };
// top-down sprites: atlas image + frame table (assets/atlas_hd.*). ok = false → simple fallback shapes
let atlas = { img: null, data: null, ok: false };
let roadLayer = null;      // the static road picture, drawn once per window size
