import type { Metadata } from "next";
import { ExperimentPage } from "@/app/lab/_components/ExperimentPage";
import { SourcePanel } from "@/app/lab/_components/SourcePanel";
import { buildSourceTabs, readSourceFile } from "@/app/lab/_lib/source";
import { ContactlessPaymentShowcase } from "./contactless-payment-showcase";

const title = "Contactless Payment | dqnamo";
const description =
  "A card reader you pay by tapping a card from your wallet, with the lights, the tick and the chime.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    siteName: "dqnamo",
    type: "website",
    url: "/lab/contactless-payment",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
};

export default async function ContactlessPaymentPage() {
  const [componentSource, showcaseSource] = await Promise.all([
    readSourceFile("components/ContactlessPayment.tsx"),
    readSourceFile(
      "app/lab/contactless-payment/contactless-payment-showcase.tsx",
    ),
  ]);
  const tabs = await buildSourceTabs([
    {
      label: "ContactlessPayment.tsx",
      source: componentSource,
      value: "component",
    },
    {
      label: "Example.tsx",
      source: showcaseSource,
      value: "example",
    },
  ]);

  return (
    <ExperimentPage
      description="A card reader you pay by tapping a card from your wallet. Swipe through your saved cards, then tap one or drag it up to the reader."
      slug="contactless-payment"
      title="Contactless Payment"
    >
      <ContactlessPaymentShowcase />
      <div className="w-full overflow-hidden rounded-[13px] border border-grayscale-3 bg-grayscale-1 small-shadow dark:border-grayscale-4 dark:bg-grayscale-3 dark:shadow-none">
        <SourcePanel tabs={tabs} />
      </div>
    </ExperimentPage>
  );
}
