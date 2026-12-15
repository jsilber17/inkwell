import type { Metadata, Viewport } from "next";
import { DataProvider } from "@/components/DataProvider";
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
    { media: "(prefers-color-scheme: light)", color: "#f4f3f0" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0c0d" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <AuthProvider>
          <DataProvider>
          <Nav />
          <main className="mx-auto max-w-xl px-4 pb-32 pt-[max(1.25rem,env(safe-area-inset-top))] md:max-w-2xl md:px-5 md:pb-16">{children}</main>
          </DataProvider>
        </AuthProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
