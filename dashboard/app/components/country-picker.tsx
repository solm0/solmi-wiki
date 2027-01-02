"use client";
import { countryCodes } from "@/lib/countries";
import { SingleCombobox } from "./single-combobox";

const names = new Intl.DisplayNames(["en"], { type: "region" });
const countries = countryCodes
  .map((id) => ({ id, label: names.of(id) + " (" + id + ")" }))
  .sort((a, b) => a.label.localeCompare(b.label, "en"));
export function countryName(code: string) {
  return names.of(code);
}

export function CountryPicker({
  value,
  onChange,
  onQueryChange,
}: {
  value?: string | null;
  onChange: (code?: string) => void;
  onQueryChange?: (query: string) => void;
}) {
  return (
    <SingleCombobox
      options={countries}
      selectedId={value ?? undefined}
      placeholder="Search countries"
      onChange={onChange}
      onQueryChange={onQueryChange}
    />
  );
}

export function PlaceCountryField({
  value,
  error,
  onChange,
}: {
  value?: string | null;
  error?: string;
  onChange: (code: string | null) => void;
}) {
  return (
    <div className="field">
      <span>Country</span>
      <CountryPicker
        value={value}
        onChange={(code) => onChange(code ?? null)}
      />
      {error && <small className="field-error">{error}</small>}
    </div>
  );
}
