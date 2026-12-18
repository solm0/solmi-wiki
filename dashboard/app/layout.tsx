import type { Metadata } from 'next';
import './styles.css';

export const metadata: Metadata = {
  title: 'min3rd database',
  description: 'Local authoring dashboard',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body spellCheck={false}>{children}</body>
    </html>
  );
}
