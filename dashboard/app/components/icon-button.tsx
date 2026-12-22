"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { iconButton } from "./ui";

export function IconButton({ children, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return <button type="button" className={`${iconButton} ${className}`.trim()} {...props}>{children}</button>;
}
