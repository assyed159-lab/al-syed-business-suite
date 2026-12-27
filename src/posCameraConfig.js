/** Keep the known-good native decoder on phones; force ZXing on desktop. */
export function getPosCameraDecoderConfig({ isMobileCamera, supportedFormats }) {
  return {
    formatsToSupport: supportedFormats,
    useBarCodeDetectorIfSupported: Boolean(isMobileCamera)
  };
}

/**
 * Phones prefer the rear camera. Desktop webcams should use the enumerated
 * device ID because many laptop cameras do not report an "environment" mode.
 */
export function getPosCameraSource({ isMobileCamera, cameras = [] }) {
  if (isMobileCamera) return { facingMode: "environment" };
  const firstAvailableCamera = cameras.find(camera => camera && camera.id);
  return firstAvailableCamera ? firstAvailableCamera.id : { facingMode: "user" };
}
