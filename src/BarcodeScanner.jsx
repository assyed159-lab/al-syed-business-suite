import React, { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { normalizeScannedBarcode } from "./barcodeUtils.js";
import { getDesktopCameraConstraints, getDesktopVideoConstraints } from "./desktopCameraConfig.js";

const scannerFormats = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR
];

export default function BarcodeScanner({ onDetected, onClose, audioReady }) {
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(true);
  const onDetectedRef = useRef(onDetected);
  const hasDetectedRef = useRef(false);
  onDetectedRef.current = onDetected;

  useEffect(() => {
    let scanner;
    let cancelled = false;

    async function startScanner() {
      try {
        // Await the AudioContext unlock initiated by the Inventory camera button.
        if (audioReady && typeof audioReady.then === "function") await audioReady;
        if (cancelled) return;
        const isMobileCamera = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        let cameraConfig = isMobileCamera ? { facingMode: "environment" } : getDesktopCameraConstraints();
        if (!isMobileCamera) {
          try {
            const cameras = await Html5Qrcode.getCameras();
            const visibleCameras = cameras.filter(camera => String(camera.label || "").trim());
            const physicalCameras = visibleCameras.filter(camera => !/virtual|obs|snap camera|manycam|droidcam/i.test(camera.label));
            const preferredCamera =
              physicalCameras.find(camera => /integrated|built.?in|webcam|camera|uvc|hd/i.test(camera.label)) ||
              physicalCameras[0];
            if (preferredCamera) cameraConfig = getDesktopCameraConstraints(preferredCamera.id);
          } catch {
            cameraConfig = getDesktopCameraConstraints();
          }
        }
        scanner = new Html5Qrcode("inventory-barcode-camera-reader", {
          verbose: false,
          // Preserve mobile native decoding; use ZXing for laptop webcams.
          experimentalFeatures: { useBarCodeDetectorIfSupported: isMobileCamera },
          formatsToSupport: scannerFormats
        });
        await scanner.start(
          cameraConfig,
          {
            fps: isMobileCamera ? 10 : 8,
            videoConstraints: isMobileCamera ? undefined : getDesktopVideoConstraints(),
            disableFlip: false
          },
          decodedText => {
            if (cancelled || hasDetectedRef.current) return;
            const barcode = normalizeScannedBarcode(decodedText);
            if (barcode) {
              hasDetectedRef.current = true;
              onDetectedRef.current(barcode);
            }
          },
          () => {}
        );
        if (!cancelled) setStarting(false);
        else await scanner.stop().catch(() => {});
      } catch (scanError) {
        if (!cancelled) {
          setStarting(false);
          setError(scanError?.message || "Camera start nahi ho saka. Browser camera permission check karein.");
        }
      }
    }

    startScanner();

    return () => {
      cancelled = true;
      if (scanner) {
        const stopAndClear = async () => {
          try {
            if (scanner.isScanning) await scanner.stop();
          } catch {}
          try {
            scanner.clear();
          } catch {}
        };
        stopAndClear();
      }
    };
  }, []);

  return (
    <div role="presentation" onClick={onClose} style={{
      position: "fixed", inset: 0, zIndex: 1200, background: "rgba(15,23,42,.72)",
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16
    }}>
      <section role="dialog" aria-modal="true" aria-labelledby="inventory-barcode-scanner-title"
        onClick={event => event.stopPropagation()}
        style={{ width: "min(520px, 100%)", background: "white", borderRadius: 16, padding: 18, boxSizing: "border-box", boxShadow: "0 24px 70px rgba(0,0,0,.3)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <h3 id="inventory-barcode-scanner-title" style={{ margin: 0 }}>Scan Product Barcode</h3>
          <button type="button" onClick={onClose} aria-label="Close barcode scanner"
            style={{ border: 0, borderRadius: 8, padding: "7px 12px", background: "#e2e8f0", fontSize: 20, cursor: "pointer" }}>×</button>
        </div>
        <p style={{ color: "#64748b", fontSize: 13 }}>Barcode ko camera ke frame ke andar seedha rakhein.</p>
        <div id="inventory-barcode-camera-reader" style={{ width: "100%", minHeight: 180, maxHeight: 220, overflow: "hidden", borderRadius: 10 }} />
        {starting && <p role="status" style={{ color: "#64748b" }}>Camera start ho raha hai...</p>}
        {error && <p role="alert" style={{ color: "#b91c1c", background: "#fef2f2", borderRadius: 8, padding: 10 }}>{error}</p>}
        <p style={{ color: "#64748b", fontSize: 12, marginBottom: 0 }}>Camera scanning ke liye secure HTTPS connection aur browser permission zaroori hai. USB/Bluetooth scanner barcode field mein direct type kar sakta hai.</p>
      </section>
    </div>
  );
}
