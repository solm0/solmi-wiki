"use client";

import { useEffect, useRef, useState } from "react";
import { fieldError, input } from "./ui";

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
  multiple = false,
  onSelectAssets,
  insertCaption = "Use as thumbnail",
  previewClassName = "w-full",
}: {
  value: string;
  error?: string;
  disabled?: boolean;
  onChange: (publicId: string) => void;
  onBlur: (publicId: string) => void;
  onError: (message?: string) => void;
  multiple?: boolean;
  onSelectAssets?: (publicIds: string[]) => void;
  insertCaption?: string;
  previewClassName?: string;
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
    image.onload = () => { setPreviewState("loaded"); onError(); };
    image.onerror = () => { setPreviewState("missing"); onError("No Cloudinary asset found."); };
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
          multiple,
          insert_caption: insertCaption,
          folder: { path: "", resource_type: "image" },
        },
        {
          insertHandler: (data) => {
            const publicIds = (data.assets ?? []).filter((item) => item.resource_type === "image" || !item.resource_type).flatMap((item) => item.public_id ? [item.public_id] : []);
            const asset = publicIds[0];
            if (asset) {
              selectedId.current = asset;
              onError();
              onChange(asset);
              onSelectAssets?.(publicIds);
              commitPreview(asset);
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
    <div className="grid gap-3">
      <div className={previewClassName}>
        {previewId && previewState === "loaded" ? (
          <img
            className="block aspect-video w-full rounded-[.45rem] border border-[#dfe2e5] bg-[#f1f2f3] object-contain"
            src={thumbnailUrl(previewId)}
            alt={`Cloudinary thumbnail: ${previewId}`}
          />
        ) : previewId ? (
          <div className="grid aspect-video w-full place-items-center rounded-[.45rem] border border-[#dfe2e5] bg-[#f1f2f3] p-4 text-center">
            {previewState === "missing" && <span className="text-[.78rem] leading-[1.4] font-normal text-[#71808a]/70">No Cloudinary asset found.</span>}
          </div>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        <input
          className={`${input} flex-1`}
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
        <button type="button" className="shrink-0 rounded-[.45rem] border border-[#dfe2e5] bg-white px-3 py-[.65rem] font-inherit text-[#394a54] hover:bg-transparent disabled:cursor-not-allowed disabled:opacity-55" disabled={disabled || opening} onClick={openLibrary}>
          {opening ? "Opening Media Library…" : "Choose from Cloudinary"}
        </button>
      </div>
      {message && <small className={fieldError} id="thumbnail-error">{message}</small>}
    </div>
  );
}
