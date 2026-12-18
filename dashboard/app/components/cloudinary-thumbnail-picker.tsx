"use client";

import { useEffect, useRef, useState } from "react";

type CloudinaryAsset = { public_id?: string; resource_type?: string };
type CloudinarySelection = { assets?: CloudinaryAsset[] };
type MediaLibraryCallbacks = { insertHandler: (data: CloudinarySelection) => void };
type MediaLibrary = { on: (event: "delete", handler: (data: CloudinarySelection) => void) => void };

declare global {
  interface Window {
    cloudinary?: {
      openMediaLibrary: (
        options: Record<string, unknown>,
        callbacks: MediaLibraryCallbacks,
      ) => MediaLibrary;
    };
  }
}

let widgetScript: Promise<void> | undefined;

function loadWidgetScript() {
  if (window.cloudinary?.openMediaLibrary) return Promise.resolve();
  if (widgetScript) return widgetScript;
  widgetScript = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://media-library.cloudinary.com/global/all.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Unable to load Cloudinary Media Library."));
    document.head.appendChild(script);
  });
  return widgetScript;
}

const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "dpqjfptr6";
const apiKey = process.env.NEXT_PUBLIC_CLOUDINARY_API_KEY;

function thumbnailUrl(publicId: string) {
  return `https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto,w_400,c_fill/${publicId}.jpg`;
}

export function CloudinaryThumbnailPicker({
  value,
  error,
  disabled = false,
  onChange,
  onBlur,
  onError,
}: {
  value: string;
  error?: string;
  disabled?: boolean;
  onChange: (publicId: string) => void;
  onBlur: (publicId: string) => void;
  onError: (message?: string) => void;
}) {
  const [opening, setOpening] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [previewId, setPreviewId] = useState("");
  const [previewState, setPreviewState] = useState<"hidden" | "loading" | "loaded" | "missing">("hidden");
  const selectedId = useRef(value);
  useEffect(() => {
    selectedId.current = value;
  }, [value]);

  function commitPreview(publicId: string) {
    const nextId = publicId.trim();
    setPreviewId(nextId);
    if (!nextId) {
      setPreviewState("hidden");
      return;
    }
    setPreviewState("loading");
    const image = new Image();
    image.onload = () => setPreviewState("loaded");
    image.onerror = () => setPreviewState("missing");
    image.src = thumbnailUrl(nextId);
  }

  useEffect(() => {
    if (value.trim()) commitPreview(value);
    // The stored value should be previewed once on mount. Deliberate manual
    // edits continue to wait for blur before they trigger a lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openLibrary() {
    setOpening(true);
    setLoadError(undefined);
    try {
      await loadWidgetScript();
      if (!window.cloudinary?.openMediaLibrary)
        throw new Error("Cloudinary Media Library is unavailable.");
      const mediaLibrary = window.cloudinary.openMediaLibrary(
        {
          cloud_name: cloudName,
          ...(apiKey ? { api_key: apiKey } : {}),
          multiple: false,
          insert_caption: "Use as thumbnail",
          folder: { path: "", resource_type: "image" },
        },
        {
          insertHandler: (data) => {
            const asset = data.assets?.find((item) => item.resource_type === "image") ?? data.assets?.[0];
            if (asset?.public_id) {
              selectedId.current = asset.public_id;
              onError();
              onChange(asset.public_id);
              commitPreview(asset.public_id);
            }
          },
        },
      );
      mediaLibrary.on("delete", (data) => {
        if (data.assets?.some((asset) => asset.public_id === selectedId.current))
          onError("This Cloudinary asset was deleted. Choose another image.");
      });
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Unable to open Cloudinary Media Library.");
    } finally {
      setOpening(false);
    }
  }

  const message = error ?? loadError;
  return (
    <div className="cloudinary-thumbnail-field">
      <div className={`thumbnail-picker${message ? " has-error" : ""}`}>
        {previewId && previewState === "loaded" ? (
          <img
            className="thumbnail-preview"
            src={thumbnailUrl(previewId)}
            alt={`Cloudinary thumbnail: ${previewId}`}
          />
        ) : previewId ? (
          <div className="thumbnail-preview thumbnail-preview-missing">
            {previewState === "missing" && <span className="thumbnail-preview-message">No Cloudinary asset found.</span>}
          </div>
        ) : null}
      </div>
      <div className="thumbnail-controls">
        <input
          value={value}
          placeholder="image_public_id"
          aria-invalid={Boolean(error)}
          aria-describedby={message ? "thumbnail-error" : undefined}
          readOnly={disabled}
          onChange={disabled ? undefined : (event) => onChange(event.target.value)}
          onBlur={(event) => {
            commitPreview(event.target.value);
            onBlur(event.target.value);
          }}
        />
        <button type="button" className="media-library-button" disabled={disabled || opening} onClick={openLibrary}>
          {opening ? "Opening Media Library…" : "Choose from Cloudinary"}
        </button>
      </div>
      {message && <small className="field-error" id="thumbnail-error">{message}</small>}
    </div>
  );
}
