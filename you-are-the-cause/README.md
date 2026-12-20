# You Are the Cause — V2

An interactive traffic piece by Kaan Acar. A camera counts the people standing in front of the screen; every person adds cars to a top-down city intersection. With 3 people the traffic jams, with 4 it locks up completely. The message: you are not stuck in traffic, you are traffic.

Made with p5.js (1.11.1) and ml5.js (bodyPose, MoveNet).

## Running

Open the site and allow camera access. Click once on the page to turn the sound on.

Keyboard (for testing without people):

- `0`–`6`: pretend this many people are standing in front of the camera
- `C`: back to the camera count
- `D`: show / hide the camera preview
- `M`: sound on / off
- `F`: fullscreen

## Files

- `index.html` — loads p5.js, ml5.js and the scripts in order
- `config.js` — settings: thresholds, vehicle types, sprites
- `state.js`, `people.js`, `traffic.js`, `render.js`, `bubbles.js`, `sound.js`, `sketch.js` — the sketch
- `assets/` — sprite atlas made from the project's sprite sheet
- `sounds/` — horn and bell recordings (Mixkit, Mixkit License), trimmed and level-matched
