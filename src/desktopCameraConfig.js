/**
 * html5-qrcode accepts exactly one camera selector key in its first start()
 * argument. Keep device selection separate from optional HD stream constraints,
 * which belong in the second start() configuration argument.
 */
export function getDesktopCameraConstraints(cameraId = "") {
  return cameraId
    ? { deviceId: { exact: cameraId } }
    : { facingMode: "user" };
}

export function getDesktopVideoConstraints() {
  return {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 15, max: 30 }
  };
}
