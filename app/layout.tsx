import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AccinV Plus — Accounting & Inventory Solutions",
  description:
    "Accounting & Inventory Solutions for M. M. Ali Shah Poultry Complex",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="font-ui" suppressHydrationWarning>{children}</body>
    </html>
  );
}
