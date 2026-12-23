/**
 * Shared Tailwind recipes for dashboard controls.  Keeping these next to the
 * React components makes the common interaction states explicit without
 * reintroducing selector-based component CSS.
 */
export const focusRing = "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#00b975]/25";
// This is the only sizing contract for standard dashboard controls. Focus uses
// a ring instead of changing the box model, so text and surrounding layout stay put.
export const control = "box-border h-[2.95rem] min-h-[2.95rem] w-full min-w-0 rounded-[.45rem] border border-[#dfe2e5] bg-white px-3 py-2 font-inherit text-inherit transition-colors";
export const input = `${control} placeholder:text-[#71808a] focus:border-[#00b975] focus:outline-none focus:ring-3 focus:ring-[#00b975]/22 aria-invalid:border-[#b63830] aria-invalid:bg-[#fff7f6] aria-invalid:focus:border-[#b63830] aria-invalid:focus:ring-[#b63830]/22`;
export const field = "relative grid gap-[.45rem] text-[.92rem] text-[#394a54] [&>span]:font-semibold";
export const fieldDescription = "text-sm text-[#71808a]";
export const fieldError = "text-sm text-[#b63830]";
export const button = `inline-flex items-center justify-center rounded-[.45rem] border-0 bg-[#ebebeb] px-[.85rem] py-2 font-inherit text-[#394a54] transition-colors hover:bg-[#d8eee3] disabled:cursor-not-allowed disabled:opacity-55 ${focusRing}`;
// Utility output is sorted by Tailwind, so variant colors must be important to
// reliably override the neutral base button background.
export const primaryButton = `${button} !bg-[#00b975] !text-white hover:!bg-[#00a86b]`;
export const dangerButton = `${button} border border-[#f2c4c0] !bg-[#fff0ef] !text-[#ad3329] hover:!bg-[#ffe2df]`;
export const iconButton = `grid size-8 place-items-center rounded-[.45rem] border-0 bg-transparent p-0 text-[#71808a] transition-colors hover:bg-[#eef0f2] hover:text-[#394a54] ${focusRing}`;
export const popover = "absolute z-20 grid gap-[.7rem] rounded-[.7rem] border border-[#dfe2e5] bg-white p-[1.2rem] shadow-[0_12px_30px_#1d29391c]";
export const optionList = "absolute z-20 max-h-56 overflow-auto rounded-[.45rem] border border-[#dfe2e5] bg-white shadow-[0_10px_25px_#1d293925] [&>button]:block [&>button]:w-full [&>button]:border-0 [&>button]:bg-transparent [&>button]:px-3 [&>button]:py-[.65rem] [&>button]:text-left [&>button]:font-inherit [&>button]:hover:bg-[#e9f8f1]";
