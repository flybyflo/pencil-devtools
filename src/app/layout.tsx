import type { Metadata } from "next";
import { PencilDevTools } from "@/pencil/PencilDevTools";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pencil DevTools demo",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        {children}
        {process.env.NODE_ENV === "development" && <PencilDevTools />}
      </body>
    </html>
  );
}
