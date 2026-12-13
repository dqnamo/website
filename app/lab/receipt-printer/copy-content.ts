export const usageSource = `"use client";

import { HouseIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import {
  ReceiptPrinter,
  type ReceiptPrinterStage,
} from "@/components/ReceiptPrinter";
import { TactileButton } from "@/components/TactileButton";

const order = {
  number: "ORD-2048",
  plan: "Pro plan",
  total: "£230.40",
};

// Replace with your payment provider, e.g. stripe.confirmPayment().
async function confirmPayment() {}

function Logo() {
  return (
    <img
      alt=""
      className="size-6"
      src="/images/receipt-printer-logo.png"
    />
  );
}

export function CheckoutStatus() {
  const [stage, setStage] = useState<ReceiptPrinterStage>("processing");

  useEffect(() => {
    let isCancelled = false;

    // 1. Payment clears: start printing.
    confirmPayment().then(() => {
      if (!isCancelled) setStage("printing");
    });

    return () => {
      isCancelled = true;
    };
  }, []);

  return (
    <ReceiptPrinter.Root
      // 2. The receipt has fully left the printer: show the done state.
      onPrinted={() => setStage("complete")}
      sound={false}
      stage={stage}
    >
      <ReceiptPrinter.Machine>
        <ReceiptPrinter.Header>
          <Logo />
          <TactileButton depth="shallow" href="/" size="sm">
            <HouseIcon aria-hidden="true" size={13} weight="fill" />
            Home
          </TactileButton>
        </ReceiptPrinter.Header>

        <ReceiptPrinter.Screen>
          {/* Any React DOM can go on the screen. */}
          <div className="space-y-4">
            <div className="flex justify-between">
              <p>{order.plan}</p>
              <strong>{order.total}</strong>
            </div>
            <ReceiptPrinter.Status />
          </div>
        </ReceiptPrinter.Screen>
      </ReceiptPrinter.Machine>

      <ReceiptPrinter.Output>
        {/* Longer receipts take longer to print and are never cut off. */}
        <ReceiptPrinter.Paper>
          <h2>Receipt</h2>
          <hr />
          <dl>
            <div>
              <dt>Total paid</dt>
              <dd>{order.total}</dd>
            </div>
          </dl>
          <ReceiptPrinter.Barcode value={order.number} />
        </ReceiptPrinter.Paper>
      </ReceiptPrinter.Output>
    </ReceiptPrinter.Root>
  );
}`;
