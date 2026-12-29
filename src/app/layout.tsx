import type { Metadata } from "next";
import {
  Fraunces,
  Noto_Sans_Devanagari,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { QueryProvider } from "@/components/providers/QueryProvider";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});

const notoSansDevanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-sans-devanagari",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CareDarwaza — Trusted Healthcare Discovery Across India",
  description:
    "Discover verified hospitals, live blood bank stock, and registered doctors across India — including Lakshadweep and Andaman & Nicobar Islands. भारत भर में भरोसेमंद स्वास्थ्य सेवा।",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${plusJakartaSans.variable} ${notoSansDevanagari.variable}`}
    >
      <body className="min-h-screen bg-[#F7F8FA] font-sans text-[#0F1E3D] antialiased">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
