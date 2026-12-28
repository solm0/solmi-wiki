import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "next-themes";
import { Suspense } from "react";
import Inspector from "./component/inspector/inspector";
import Script from "next/script";
import MainContentShell from "./component/layout/MainContentShell";
import ThemeButton from "./component/atoms/theme-button";
import AppChrome from "./component/layout/AppChrome";

export const metadata: Metadata = {
  title: "solmi.wiki",
  description: "Website of Solmi Jeong",
  icons: {
    icon: '/favicon.png',
  }
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <body
        className={`antialiased font-normal md:overflow-hidden overflow-x-hidden bg-background`}
      >
        <ThemeProvider disableTransitionOnChange>
          <AppChrome content={children}><Script src="//gc.zgo.at/count.js" data-goatcounter="https://solmiwiki.goatcounter.com/count" strategy="afterInteractive" /><ThemeButton /><div className="flex h-screen w-full pt-0 gap-0"><Suspense><Inspector /></Suspense><MainContentShell>{children}</MainContentShell></div></AppChrome>
        </ThemeProvider>
      </body>
    </html>
  );
}
