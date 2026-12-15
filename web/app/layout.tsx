import type { Metadata, Viewport } from "next";
import { Nav } from "@/components/Nav";
import { ServiceWorker } from "@/components/ServiceWorker";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "Inkwell",
  description: "A daily fiction writing coach and reading log",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Inkwell", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f3ec" },
    { media: "(prefers-color-scheme: dark)", color: "#121110" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <AuthProvider>
          <Nav />
          <main className="mx-auto max-w-3xl px-4 pb-28 pt-[max(1rem,env(safe-area-inset-top))] md:pb-12">{children}</main>
        </AuthProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
