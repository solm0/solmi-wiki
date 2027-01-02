'use client'

import { usePathname } from 'next/navigation';

export default function MainContentShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const fullscreen = pathname === '/map' || pathname === '/graph' || pathname === '/photobook';
  return (
    <main className="main-content-shell flex-1 min-w-0 min-h-0 flex flex-col w-full items-start overflow-y-hidden overflow-x-hidden focus:outline-hidden">
      <div
        className={fullscreen ? 'flex min-h-0 w-full flex-1 overflow-hidden' : 'mx-auto flex min-h-0 w-full max-w-[70.25rem] flex-1 justify-center gap-7 overflow-hidden px-4 md:px-5'}
      >
        {children}
      </div>
    </main>
  );
}
