import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stellar Policy Pay · Spending controls for AI agents",
  description: "Fund independent agent vaults on Stellar, approve spending with GenLayer, and verify each USDC settlement.",
  icons: { icon: "/aperture.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
