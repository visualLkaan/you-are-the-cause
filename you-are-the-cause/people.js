// noprotect
// people.js — Camera people counting and the traffic state it drives (FLOWING / BUSY / JAMMED / GRIDLOCK).

// ---------------------------------------------------------------- people
function countPeople() {
  let n = 0;
  for (const p of poses) {
    const good = p.keypoints.filter((k) => k.confidence > 0.3).length;
    if (good >= CONFIG.minKeypoints) n++;
  }
  return n;
}

function updatePeople() {
  const raw = manual !== null ? manual : countPeople();
  if (raw !== rawCount) { rawCount = raw; rawSince = millis(); }
  const delay = manual !== null ? 0 : CONFIG.countDelay;
  if (rawCount !== people && millis() - rawSince >= delay) {
    while (batches.length < rawCount) batches.push(floor(random(CONFIG.perPersonMin, CONFIG.perPersonMax + 1)));
    while (batches.length > rawCount) batches.pop();
    if (rawCount > people) queueBrakeSound();
    people = rawCount;
  }
}

function trafficState() {
  if (people >= CONFIG.gridlockAt) return "GRIDLOCK";
  if (people >= CONFIG.jamAt) return "JAMMED";
  if (people >= 1) return "BUSY";
  return "FLOWING";
}

function targetVehicles() {
  const extra = CONFIG.crowdExtra[min(people, CONFIG.crowdExtra.length - 1)];
  return CONFIG.baseVehicles + batches.reduce((a, b) => a + b, 0) + extra;
}
