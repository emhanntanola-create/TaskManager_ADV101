import { Bree_Serif, DM_Sans } from "next/font/google";
import "./globals.css";

const breeSerif = Bree_Serif({
  weight: "400",
  variable: "--font-heading",
  subsets: ["latin"],
});

const dmSans = DM_Sans({
  variable: "--font-body",
  subsets: ["latin"],
});

export const metadata = {
  title: "TaskManager | Your personal student planner",
  description: "Plan. Organize. Achieve.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head><meta charSet="UTF-8" /></head>
      <body className={`${breeSerif.variable} ${dmSans.variable}`}>
        {children}
      </body>
    </html>
  );
}
