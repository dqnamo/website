"use client";

import {
  SpeakerHighIcon,
  SpeakerSlashIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useState } from "react";
import {
  ContactlessPayment,
  type PaymentCard,
} from "@/components/ContactlessPayment";

const stageGridStyle = {
  backgroundImage:
    "linear-gradient(var(--color-grayscale-4) 1px, transparent 1px), linear-gradient(90deg, var(--color-grayscale-4) 1px, transparent 1px)",
  backgroundSize: "24px 24px",
  maskImage: "radial-gradient(circle at center, black, transparent 76%)",
};

const savedCards: PaymentCard[] = [
  {
    holder: "dqnamo",
    id: "visa-debit",
    ink: "light",
    label: "Debit",
    last4: "4242",
    network: "visa",
    surfaceClassName:
      "bg-[linear-gradient(135deg,#2a2a30_0%,#121215_55%,#050506_100%)]",
  },
  {
    holder: "dqnamo",
    id: "mastercard-world",
    ink: "dark",
    label: "World",
    last4: "8210",
    network: "mastercard",
    surfaceClassName:
      "bg-[linear-gradient(135deg,#fbf8f1_0%,#eee8da_60%,#e2dac8_100%)]",
  },
  {
    holder: "dqnamo",
    id: "amex-gold",
    ink: "dark",
    label: "Gold",
    last4: "1005",
    network: "amex",
    // Brushed metal: fine grain, a soft pool of light and a falling-off shade.
    surfaceClassName:
      "bg-[repeating-linear-gradient(0deg,rgb(255_255_255/0.035)_0_1px,transparent_1px_3px),repeating-linear-gradient(0deg,rgb(90_60_10/0.03)_0_1px,transparent_1px_7px),radial-gradient(85%_75%_at_22%_18%,rgb(255_244_212/0.8),transparent_70%),radial-gradient(110%_95%_at_95%_105%,rgb(140_100_35/0.5),transparent_65%),linear-gradient(160deg,#ead49b_0%,#d7b871_48%,#c4a057_100%)]",
  },
  {
    holder: "dqnamo",
    id: "visa-travel",
    ink: "light",
    label: "Travel",
    last4: "7719",
    network: "visa",
    surfaceClassName:
      "bg-[linear-gradient(140deg,#3d63ff_0%,#2337c9_50%,#141f7a_100%)]",
  },
];

export function ContactlessPaymentShowcase() {
  const [sound, setSound] = useState(true);

  return (
    <div className="w-full overflow-hidden rounded-[13px] border border-grayscale-3 bg-grayscale-1 small-shadow dark:border-grayscale-4 dark:bg-grayscale-3 dark:shadow-none">
      <div className="relative flex flex-col items-center overflow-hidden bg-grayscale-1 px-6 pt-14 pb-10 dark:bg-grayscale-2 max-[520px]:px-4">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.38]"
          style={stageGridStyle}
        />

        <button
          aria-label={sound ? "Mute the chime" : "Play the chime"}
          aria-pressed={sound}
          className="absolute top-3 right-3 z-30 flex size-8 items-center justify-center rounded-lg border border-grayscale-4 bg-grayscale-1 text-grayscale-11 transition-colors hover:bg-grayscale-3 hover:text-grayscale-12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grayscale-7 dark:bg-grayscale-3 dark:hover:bg-grayscale-4"
          onClick={() => setSound((current) => !current)}
          type="button"
        >
          {sound ? (
            <SpeakerHighIcon size={15} weight="bold" />
          ) : (
            <SpeakerSlashIcon size={15} weight="bold" />
          )}
        </button>

        <ContactlessPayment
          cadence="/month"
          cards={savedCards}
          className="relative z-[1]"
          note="Billed monthly"
          plan="Pro plan"
          price="£24"
          sound={sound}
        />

        <p className="relative z-[1] mt-6 text-center text-grayscale-9 text-xs">
          Swipe to switch cards. Tap or drag one up to pay.
        </p>
      </div>
    </div>
  );
}
