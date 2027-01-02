import { countryCodes } from "./countries";
export type PhotoLocation = { country: string | null; city: string | null };
export const emptyLocation: PhotoLocation = { country: null, city: null };
export type LocationEdit = Partial<PhotoLocation>;
export function validLocation(value: unknown): value is PhotoLocation {
  if (!value || typeof value !== "object") return false;
  const { country, city } = value as PhotoLocation;
  return (
    (country === null || countryCodes.includes(country)) &&
    (city === null ||
      (typeof city === "string" &&
        city.length <= 120 &&
        !!city.trim() &&
        !/[\u0000-\u001f]/.test(city)))
  );
}
export function applyLocation(
  current: PhotoLocation,
  patch: LocationEdit,
  fillOnly: boolean,
): PhotoLocation {
  const next = { ...current };
  for (const key of ["country", "city"] as const) {
    const value = patch[key];
    if (value !== undefined && (!fillOnly || current[key] === null))
      next[key] = value;
  }
  return next;
}
