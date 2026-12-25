'use client'

import { useState, useEffect } from 'react';
import { useTheme } from 'next-themes';

export default function ThemeButton() {
  const [mounted, setMounted] = useState(false);
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return null;
  }

  const handleTheme = () => {
    if (theme === 'light') {
      setTheme("dark");
    } else {
      setTheme("light");
    }
  }

  return (
    <button
      className='fixed top-4 right-4 flex h-6 w-6 items-center justify-center rounded-sm text-text-900 pointer-events-auto transition-colors duration-300 hover:text-text-700 md:top-5 md:right-5 z-80'
      onClick={handleTheme}
      id='theme-button'
      title='테마 전환'
      type='button'
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor" stroke="none" />
      </svg>
    </button>
  )
}
