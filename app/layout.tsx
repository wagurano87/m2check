import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Fed Liquidity Dashboard",
  description: "US monetary liquidity dashboard powered by FRED and Supabase.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
