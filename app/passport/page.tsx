import type { Metadata } from "next";
import { PassportExperience } from "./passport-experience";

const title = "Passport | dqnamo";
const description =
  "A design engineering passport. Answer a question, get a stamp.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    siteName: "dqnamo",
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
  return <PassportExperience />;
}
