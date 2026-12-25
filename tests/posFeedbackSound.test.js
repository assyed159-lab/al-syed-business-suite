import test from "node:test";
import assert from "node:assert/strict";
import { playPosFeedbackBeep, primePosFeedbackAudio } from "../src/posFeedbackSound.js";

test("POS sound safely degrades when browser audio is unavailable", () => {
  const previousWindow = globalThis.window;
  try {
    delete globalThis.window;
    assert.equal(primePosFeedbackAudio(), false);
    assert.equal(playPosFeedbackBeep(), false);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test("POS product confirmation plays a short 880 Hz beep", () => {
  const previousWindow = globalThis.window;
  const events = [];
  class MockAudioContext {
    state = "running";
    currentTime = 1;
    destination = {};
    createOscillator() {
      return {
        type: "",
        frequency: { setValueAtTime: (value, time) => events.push(["frequency", value, time]) },
        connect: () => {},
        start: time => events.push(["start", time]),
        stop: time => events.push(["stop", time]),
        disconnect: () => {},
        onended: null
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime: (value, time) => events.push(["gain-set", value, time]),
          exponentialRampToValueAtTime: (value, time) => events.push(["gain-ramp", value, time])
        },
        connect: () => {},
        disconnect: () => {}
      };
    }
  }

  try {
    globalThis.window = { AudioContext: MockAudioContext };
    assert.equal(primePosFeedbackAudio(), true);
    assert.equal(playPosFeedbackBeep(), true);
    assert.ok(events.some(event => event[0] === "frequency" && event[1] === 880));
    assert.ok(events.some(event => event[0] === "start"));
    assert.ok(events.some(event => event[0] === "stop"));
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
