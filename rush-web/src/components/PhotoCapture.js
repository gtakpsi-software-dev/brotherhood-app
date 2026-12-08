"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import Button from "./ui/Button";
import Notice from "./ui/Notice";

const MAX_SIDE = 600;
const MAX_BYTES = 400 * 1024;
const QUALITIES = [0.8, 0.7, 0.6, 0.5];

const toBlob = (canvas, quality) => new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

async function encode(source, width, height, mirror) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const quality of QUALITIES) {
    const blob = await toBlob(canvas, quality);
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("That photo is too large. Try another one.");
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("We couldn't read that image. Try a JPEG or PNG photo."));
    };
    img.src = url;
  });
}

const cameraMessage = (error) => {
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError") return "Camera access was blocked. You can upload a photo instead, or allow the camera in your browser settings.";
  if (error?.name === "NotFoundError" || error?.name === "OverconstrainedError") return "We couldn't find a camera. Upload a photo instead.";
  return "The camera isn't available right now. Upload a photo instead.";
};

export default function PhotoCapture({ currentUrl, onSaved, saveLabel = "Use this photo", onCancel }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);
  const [mode, setMode] = useState("idle");
  const [ready, setReady] = useState(false);
  const [blob, setBlob] = useState(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [cameraError, setCameraError] = useState("");
  const [saving, setSaving] = useState(false);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setReady(false);
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  useEffect(() => {
    if (!blob) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(blob);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  useEffect(() => {
    if (mode !== "camera" || !videoRef.current || !streamRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    videoRef.current.play().catch(() => {});
  }, [mode]);

  const startCamera = async () => {
    setError("");
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Your browser can't open the camera here. Upload a photo instead.");
      return;
    }
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 1280 } },
        audio: false,
      });
      setBlob(null);
      setMode("camera");
    } catch (err) {
      stopCamera();
      setCameraError(cameraMessage(err));
    }
  };

  const capture = async () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    try {
      setBlob(await encode(video, video.videoWidth, video.videoHeight, true));
      stopCamera();
      setMode("review");
    } catch (err) {
      setError(err.message);
    }
  };

  const pickFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }
    try {
      const img = await loadImage(file);
      setBlob(await encode(img, img.naturalWidth, img.naturalHeight, false));
      stopCamera();
      setMode("review");
    } catch (err) {
      setError(err.message);
    }
  };

  const retake = () => {
    setBlob(null);
    setError("");
    setMode("idle");
  };

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const { registration } = await api.uploadPhoto(blob);
      onSaved(registration);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  const frame = "relative mx-auto aspect-[3/4] w-full max-w-xs overflow-hidden rounded-[30px] bg-navy-deep";

  return (
    <div className="space-y-5">
      <input ref={fileRef} type="file" accept="image/*" capture="user" onChange={pickFile} className="sr-only" tabIndex={-1} aria-hidden />

      {mode === "camera" && (
        <>
          <div className={frame}>
            <video ref={videoRef} playsInline muted autoPlay onLoadedMetadata={() => setReady(true)} className="mirror h-full w-full object-cover" aria-label="Camera preview" />
          </div>
          <div className="flex flex-col gap-3">
            <Button onClick={capture} disabled={!ready} size="lg" className="w-full">
              Take photo
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                stopCamera();
                setMode("idle");
              }}
              className="w-full"
            >
              Close camera
            </Button>
          </div>
        </>
      )}

      {mode === "review" && preview && (
        <>
          <div className={frame}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Your new photo" className="h-full w-full object-cover" />
          </div>
          <div className="flex flex-col gap-3">
            <Button onClick={save} disabled={saving} size="lg" className="w-full">
              {saving ? "Uploading..." : saveLabel}
            </Button>
            <Button variant="outline" onClick={retake} disabled={saving} className="w-full">
              Retake
            </Button>
          </div>
        </>
      )}

      {mode === "idle" && (
        <>
          <div className={`${frame} flex items-center justify-center`}>
            {currentUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={currentUrl} alt="Your current photo" className="h-full w-full object-cover" />
            ) : (
              <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" className="h-24 w-24 text-paper/30">
                <circle cx="12" cy="8.5" r="3.5" />
                <path d="M5 19.5c1.2-3.2 3.8-5 7-5s5.8 1.8 7 5" strokeLinecap="round" />
              </svg>
            )}
          </div>
          <ul className="space-y-1 text-sm text-ink-soft">
            <li>Face the camera, shoulders up, good light.</li>
            <li>No sunglasses, hats or group photos.</li>
            <li>Brothers use this to remember who they met.</li>
          </ul>
          <Notice tone="info">{cameraError}</Notice>
          <div className="flex flex-col gap-3">
            {!cameraError && (
              <Button onClick={startCamera} size="lg" className="w-full">
                {currentUrl ? "Retake with camera" : "Open camera"}
              </Button>
            )}
            <Button variant={cameraError ? "primary" : "outline"} size={cameraError ? "lg" : "md"} onClick={() => fileRef.current?.click()} className="w-full">
              Upload a photo
            </Button>
            {onCancel && (
              <Button variant="ghost" onClick={onCancel} className="w-full">
                Cancel
              </Button>
            )}
          </div>
        </>
      )}

      <Notice tone="error">{error}</Notice>
    </div>
  );
}
