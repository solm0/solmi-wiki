"use client";
import { useState } from "react";
import type { LibraryAsset } from "@/lib/media-library";
import {
  applyLocation,
  emptyLocation,
  validLocation,
  type LocationEdit,
  type PhotoLocation,
} from "@/lib/photo-location";
import {
  ContentModal,
  ModalActions,
  ModalHeading,
} from "../components/content-modal";
import { SingleCombobox } from "../components/single-combobox";
import { CountryPicker, countryName } from "../components/country-picker";
import {
  button,
  field,
  fieldError,
  primaryButton,
} from "../components/ui";

export function locationLabel(location?: PhotoLocation) {
  return [location?.city, location?.country && countryName(location.country)]
    .filter(Boolean)
    .join(", ");
}
export type LocationChange = { id: string; location: PhotoLocation };

export function LocationDialog({
  photos,
  assets,
  skipped,
  onClose,
  onSave,
}: {
  photos: LibraryAsset[];
  assets: LibraryAsset[];
  skipped: number;
  onClose: () => void;
  onSave: (changes: LocationChange[]) => void;
}) {
  const [country, setCountry] = useState<string>();
  const [countryQuery, setCountryQuery] = useState("");
  const [city, setCity] = useState("");
  const [fillOnly, setFillOnly] = useState(false);
  const [clearCountry, setClearCountry] = useState(false);
  const [clearCity, setClearCity] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const patch: LocationEdit = {};
  if (clearCountry) patch.country = null;
  else if (country) patch.country = country;
  if (clearCity) patch.city = null;
  else if (city.trim()) patch.city = city.trim().normalize();
  const cities = [
    ...new Set(
      assets.flatMap((a) =>
        a.location?.city && (!country || country === a.location.country)
          ? [a.location.city]
          : [],
      ),
    ),
  ].sort();
  let changed = 0,
    overwritten = 0;
  for (const photo of photos) {
    const before = photo.location ?? emptyLocation;
    const after = applyLocation(before, patch, fillOnly);
    const keys = (["country", "city"] as const).filter(
      (k) => before[k] !== after[k],
    );
    if (keys.length) changed++;
    if (keys.some((k) => before[k] !== null)) overwritten++;
  }
  async function save() {
    if (countryQuery.trim() && !country && !clearCountry) {
      setError("Select a country from the list or clear the search.");
      return;
    }
    if (!validLocation({ ...emptyLocation, ...patch })) {
      setError("Enter a valid city of up to 120 characters.");
      return;
    }
    if (!changed) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/media/location", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: photos.map((a) => a.id), patch, fillOnly }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message);
        return;
      }
      onSave(data.changes);
    } catch {
      setError("Could not save the location. Reload and try again.");
    } finally {
      setBusy(false);
    }
  }
  const current = [
    ...new Set(photos.map((p) => locationLabel(p.location) || "No location")),
  ];
  return (
    <ContentModal
      label="Edit location"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="grid gap-4">
        <ModalHeading
          title="Edit location"
          description={
            photos.length +
            " included · " +
            (skipped ? skipped + " excluded skipped · " : "") +
            (current.length === 1 ? current[0] : "Multiple locations")
          }
        />
        <p className="text-sm text-[#71808a]">
          Leave a field blank to keep its current value. Changes apply
          everywhere these photos appear in the photobook.
        </p>
        <div className={field}>
          <div className="flex justify-between">
            <strong>Country</strong>
            <label className="check">
              <input
                type="checkbox"
                checked={clearCountry}
                disabled={fillOnly || busy}
                onChange={(e) => {
                  setClearCountry(e.target.checked);
                  setCountryQuery("");
                  setError("");
                }}
              />
              Clear country
            </label>
          </div>
          {!clearCountry && (
            <CountryPicker
              value={country}
              onQueryChange={(q) => {
                setCountryQuery(q);
                setError("");
              }}
              onChange={(v) => {
                setCountry(v);
                setCountryQuery("");
                setError("");
              }}
            />
          )}
        </div>
        <div className={field}>
          <div className="flex justify-between">
            <label htmlFor="location-city" className="font-semibold">
              City
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={clearCity}
                disabled={fillOnly || busy}
                onChange={(e) => {
                  setClearCity(e.target.checked);
                  setError("");
                }}
              />
              Clear city
            </label>
          </div>
          {!clearCity && (
            <SingleCombobox
              options={cities.map((name) => ({ id: name, label: name }))}
              freeText={{ id: "location-city", maxLength: 120, value: city, disabled: busy }}
              placeholder="Enter or select a city"
              onChange={(value) => {
                setCity(value ?? "");
                setError("");
              }}
            />
          )}
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={fillOnly}
            disabled={busy || clearCity || clearCountry}
            onChange={(e) => setFillOnly(e.target.checked)}
          />
          Fill empty fields only
        </label>
        <p className="text-sm" aria-live="polite">
          {changed} to update · {overwritten} with existing values to replace
        </p>
        {error && (
          <small role="alert" className={fieldError}>
            {error}
          </small>
        )}
        <ModalActions>
          <button className={button} disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            className={primaryButton}
            disabled={busy || !changed}
            onClick={save}
          >
            {busy ? "Saving…" : "Save location"}
          </button>
        </ModalActions>
      </div>
    </ContentModal>
  );
}
