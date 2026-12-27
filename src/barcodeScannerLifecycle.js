export function createScannerTeardown(getScanner) {
  let stopPromise = null;

  return async function stopAndClearScanner() {
    if (stopPromise) {
      await stopPromise;
      return;
    }

    const scanner = getScanner();
    if (!scanner) return;

    stopPromise = (async () => {
      try {
        if (scanner.isScanning) await scanner.stop();
      } catch {
        // A failed stop must not prevent the video element from being cleared.
      }

      try {
        scanner.clear();
      } catch {
        // The scanner may already have been cleared during unmount.
      }
    })();

    try {
      await stopPromise;
    } finally {
      stopPromise = null;
    }
  };
}
