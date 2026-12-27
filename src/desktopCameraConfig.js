/**
 * Laptop webcams often default to 640x480. Request an HD stream so small
 * retail barcodes retain enough pixels for reliable local decoding.
 * Ideal constraints remain browser-negotiable and do not hard-fail lower-res cameras.
 */
export function getDesktopCameraConstraints(cameraId = "") {
  const constraints = {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 15, max: 30 }
  };
  if (cameraId) constraints.deviceId = { exact: cameraId };
  else constraints.facingMode = "user";
  return constraints;
}
