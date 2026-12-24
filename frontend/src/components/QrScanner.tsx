import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { Camera, ImageUp, Square } from "lucide-react";

interface QrScannerProps {
  onDecoded: (text: string) => void;
}

export default function QrScanner({ onDecoded }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scannerError, setScannerError] = useState("");
  const [scanHint, setScanHint] = useState("");

  function stopCamera() {
    try {
      controlsRef.current?.stop();
    } catch {
      // ignore stop errors
    }
    controlsRef.current = null;

    const video = videoRef.current;
    if (video && video.srcObject) {
      const stream = video.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
    setScanning(false);
  }

  useEffect(() => {
    return () => {
      try {
        controlsRef.current?.stop();
      } catch {
        // ignore cleanup errors
      }
      const video = videoRef.current;
      if (video && video.srcObject) {
        const stream = video.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  async function startCamera() {
    setScannerError("");
    setScanHint("");

    if (window.location.protocol !== "https:" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      setScannerError(
        "Camera scanning requires HTTPS. Open the deployed HTTPS site, or use Upload QR Image and paste the token."
      );
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setScannerError(
        "Camera is not available in this browser. Upload a QR image or take one from another app."
      );
      return;
    }

    try {
      setScanning(true);
      const reader = new BrowserMultiFormatReader(undefined, {
        delayBetweenScanAttempts: 250,
      });

      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } },
        videoRef.current || undefined,
        (result) => {
          if (!result) return;
          const text = result.getText();
          stopCamera();
          onDecoded(text);
        }
      );
      controlsRef.current = controls;
      setScanHint("Camera started — point it at the student's QR code.");
    } catch (err) {
      console.error("Camera scan failed:", err);
      stopCamera();
      setScannerError(
        "Unable to access the camera. Allow Camera permission in browser settings, or upload/take a QR image."
      );
    }
  }

  async function handleImageUpload(file: File | undefined) {
    if (!file) return;
    setScannerError("");
    setScanHint("");
    const reader = new BrowserMultiFormatReader();
    const objectUrl = URL.createObjectURL(file);
    try {
      const result = await reader.decodeFromImageUrl(objectUrl);
      onDecoded(result.getText());
    } catch {
      setScannerError("Could not find a QR code in that image. Try a clearer screenshot.");
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  return (
    <div className="pt-card" style={{ marginBottom: 18 }}>
      <div className="pt-card-head" style={{ marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Scan Student QR</h2>
          <p style={{ margin: "6px 0 0", color: "#8f9bb4", fontSize: 13 }}>
            Use your webcam / phone camera or upload a screenshot of the student&apos;s QR code.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        {!scanning ? (
          <button
            type="button"
            className="pt-btn pt-btn-primary"
            onClick={() => {
              void startCamera();
            }}
          >
            <Camera size={16} /> Start Camera Scan
          </button>
        ) : (
          <button
            type="button"
            className="pt-btn pt-btn-danger"
            onClick={stopCamera}
          >
            <Square size={16} /> Stop Camera
          </button>
        )}

        <button
          type="button"
          className="pt-btn pt-btn-secondary"
          onClick={() => fileInputRef.current?.click()}
        >
          <ImageUp size={16} /> Upload QR Image
        </button>
        <button
          type="button"
          className="pt-btn pt-btn-secondary"
          onClick={() => photoInputRef.current?.click()}
        >
          <Camera size={16} /> Take QR Photo
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={(e) => {
            void handleImageUpload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: "none" }}
          onChange={(e) => {
            void handleImageUpload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>

      <div
        style={{
          display: scanning ? "block" : "none",
          borderRadius: 14,
          overflow: "hidden",
          border: "1px solid rgba(155,122,255,.35)",
          maxWidth: 420,
          marginBottom: 10,
        }}
      >
        <video
          ref={videoRef}
          muted
          playsInline
          style={{ width: "100%", display: "block", background: "#000" }}
        />
      </div>

      {scanHint && (
        <div className="pt-alert success" style={{ marginBottom: 0 }}>
          {scanHint}
        </div>
      )}
      {scannerError && (
        <div className="pt-alert error" style={{ marginBottom: 0 }}>
          {scannerError}
        </div>
      )}
    </div>
  );
}
