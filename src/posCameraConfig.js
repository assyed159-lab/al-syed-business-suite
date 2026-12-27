/** Keep the known-good native decoder on phones; force ZXing on desktop. */
export function getPosCameraDecoderConfig({ isMobileCamera, supportedFormats }) {
  return {
    formatsToSupport: supportedFormats,
    useBarCodeDetectorIfSupported: Boolean(isMobileCamera)
  };
}
