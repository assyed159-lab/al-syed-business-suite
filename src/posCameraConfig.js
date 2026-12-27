const DESKTOP_NATIVE_FORMATS = [
  ["QR_CODE", "qr_code"], ["AZTEC", "aztec"], ["CODABAR", "codabar"],
  ["CODE_39", "code_39"], ["CODE_93", "code_93"], ["CODE_128", "code_128"],
  ["DATA_MATRIX", "data_matrix"], ["ITF", "itf"], ["EAN_13", "ean_13"],
  ["EAN_8", "ean_8"], ["PDF_417", "pdf417"], ["UPC_A", "upc_a"], ["UPC_E", "upc_e"]
];

/** Select only browser-supported desktop formats; preserve mobile behavior. */
export function getPosCameraDecoderConfig({ isMobileCamera, supportedFormats, nativeSupportedFormats = [], formatEntries = [], qrCodeFormat }) {
  if (isMobileCamera) return { formatsToSupport: supportedFormats, useBarCodeDetectorIfSupported: true };
  const nativeNames = new Set(nativeSupportedFormats);
  const desktopFormats = formatEntries.filter(([, name]) => nativeNames.has(name)).map(([format]) => format);
  const hasQrDecoder = desktopFormats.includes(qrCodeFormat);
  const hasRetailBarcodeDecoder = desktopFormats.some(format => format !== qrCodeFormat);
  if (hasQrDecoder && hasRetailBarcodeDecoder) {
    return { formatsToSupport: desktopFormats, useBarCodeDetectorIfSupported: true };
  }
  return { formatsToSupport: supportedFormats, useBarCodeDetectorIfSupported: false };
}

export function getDesktopNativeFormatEntries(supportedFormatEnum) {
  return DESKTOP_NATIVE_FORMATS.filter(([key]) => supportedFormatEnum[key] !== undefined)
    .map(([key, name]) => [supportedFormatEnum[key], name]);
}
