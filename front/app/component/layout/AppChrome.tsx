'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export default function AppChrome({ children, content }: { children: ReactNode; content: ReactNode }) {
  return usePathname().startsWith('/preview/') ? content : children;
}
