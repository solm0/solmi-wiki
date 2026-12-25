'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const menus = [
  { href: '/', name: 'Timeline' },
  { href: '/graph', name: 'Graph' },
  { href: '/works', name: 'Works' },
  { href: '/fonts', name: 'Fonts' },
  { href: '/photobook', name: 'Photobook' },
  { href: '/map', name: 'Map' },
];

export default function Menus({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav aria-label="메인 메뉴" className="flex w-full flex-col items-start gap-1 text-text-800">
      {menus.map(({ href, name }) => {
        const isActive = href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
        return <Link key={href} href={href} aria-current={isActive ? 'page' : undefined} onClick={onNavigate} className={clsx('whitespace-nowrap font-medium rounded-sm px-2.5 py-1 text-sm transition-colors duration-200', isActive ? 'bg-green-100 text-green-900' : 'hover:bg-button-100')}>{name}</Link>;
      })}
    </nav>
  );
}
