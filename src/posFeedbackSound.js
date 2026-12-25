let audioContext = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioContext || audioContext.state === "closed") {
    try {
      audioContext = new AudioContextClass();
    } catch {
      return null;
    }
  }
  return audioContext;
}

/**
 * Call from a user gesture (for example, the Open Camera button) so browsers
 * allow the later camera-decoded scan to play its confirmation sound.
 */
export function primePosFeedbackAudio() {
  const context = getAudioContext();
  if (!context) return false;
  if (context.state !== "running") {
    try {
      // Resume from the camera-button gesture and let startup await the unlock.
      return context.resume().then(() => context.state === "running").catch(() => false);
    } catch {
      return false;
    }
  }
  return true;
}

/** Play a short, soft POS confirmation beep after a product is added. */
export function playPosFeedbackBeep() {
  const context = getAudioContext();
  if (!context) return false;

  const play = () => {
    if (context.state !== "running") return;
    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const now = context.currentTime;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.105);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.11);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    } catch {
      // Audio feedback is optional; it must never interrupt POS checkout.
    }
  };

  // Browsers can report "suspended" or "interrupted" after camera use,
  // tab visibility changes, or device audio-route changes. Always attempt
  // to resume before playing instead of silently dropping the confirmation.
  if (context.state !== "running") {
    context.resume().then(play).catch(() => {});
  } else {
    play();
  }
  return true;
}
