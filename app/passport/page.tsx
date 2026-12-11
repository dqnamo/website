import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { PassportExperience } from "./passport-experience";

// Goodspeed's type: Geist, with Geist Mono for the labels.
const geist = Geist({
  subsets: ["latin"],
  variable: "--font-passport-sans",
  weight: ["300", "400", "500"],
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-passport-mono",
  weight: ["400", "500", "700"],
});

const title = "Passport | Goodspeed";
const description = "The Goodspeed passport. Answer a question, get a stamp.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    siteName: "Goodspeed",
    type: "website",
    url: "/passport",
  },
  twitter: {
    card: "summary",
    title,
    description,
  },
};

export default function PassportPage() {
  return (
    <PassportExperience className={`${geist.variable} ${geistMono.variable}`} />
  );
}
