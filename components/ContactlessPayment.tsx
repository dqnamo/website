"use client";

import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react/dist/ssr";
import {
  AnimatePresence,
  animate,
  type MotionValue,
  motion,
  type PanInfo,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { cn } from "@/helpers/classname-helper";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export type CardNetwork = "visa" | "mastercard" | "amex";

export type PaymentCard = {
  id: string;
  network: CardNetwork;
  /** Shown top left of the card, like "Debit" or "Gold". */
  label: string;
  last4: string;
  holder: string;
  /** Tailwind classes for the card's surface. */
  surfaceClassName: string;
  /** Whether the printing on the card is light or dark. */
  ink: "light" | "dark";
};

export type ContactlessPaymentProps = {
  cards: readonly PaymentCard[];
  /** What's being bought, like "Pro plan". */
  plan: string;
  /** The price, like "£24". */
  price: string;
  /** What the price is per, like "/month". */
  cadence?: string;
  /** A line under the price, like "Billed monthly". */
  note?: string;
  /** Plays the success chime. */
  sound?: boolean;
  /** Shown on the reader's thank-you screen once paid. */
  appIcon?: ReactNode;
  /** A line of help under the wallet, hidden once paid. */
  hint?: ReactNode;
  onPaid?: (card: PaymentCard) => void;
  /** Called from the thank-you screen's button, which also starts over. */
  onGetStarted?: () => void;
  className?: string;
};

type Phase =
  | "idle"
  | "presenting"
  | "reading"
  | "approved"
  | "complete"
  | "resetting";

/** Where the light falls on a card: the pointer across it, 0 to 1, and how bright the glare is. */
export type CardShine = {
  glare: MotionValue<number>;
  x: MotionValue<number>;
  y: MotionValue<number>;
};

type CardHandle = {
  element: HTMLElement;
  lift: MotionValue<number>;
  tilt: MotionValue<number>;
  x: MotionValue<number>;
  y: MotionValue<number>;
};

const easeOut = [0.23, 1, 0.32, 1] as const;
const easeInOut = [0.77, 0, 0.175, 1] as const;

const networkNames: Record<CardNetwork, string> = {
  amex: "Amex",
  mastercard: "Mastercard",
  visa: "Visa",
};

/** How far the cards behind the front one drop and shrink, per step back. */
const DECK_STEP_Y = 11;
const DECK_STEP_SCALE = 0.06;
const DECK_VISIBLE = 3;

/** The front card leans out of the wallet a little under the pointer. */
const HOVER_POSE = { lift: 0.35, tilt: 4, y: -14 };
const REST_POSE = { lift: 0, tilt: 0, y: 0 };

/**
 * The card glides up to the reader in one smooth move, turning as it goes,
 * and is held over it at an angle rather than square.
 */
const FLIGHT_SECONDS = 0.7;
const LANDING_LIFT = 0.5;
const LANDING_TILT = 10;

/** How far the front card tips towards the pointer, in degrees. */
const POINTER_TILT = 7;

/** Milliseconds between the reader's four status lights coming on. */
const LIGHT_STEP = 150;

/* -------------------------------------------------------------------------- */
/* Sound                                                                       */
/* -------------------------------------------------------------------------- */

let sharedAudioContext: AudioContext | null = null;

function getAudioContext() {
  if (typeof window === "undefined" || !("AudioContext" in window)) {
    return null;
  }

  sharedAudioContext ??= new AudioContext();

  if (sharedAudioContext.state === "suspended") {
    void sharedAudioContext.resume();
  }

  return sharedAudioContext;
}

/**
 * Two bright, bell-like notes a fourth apart, the second ringing on. Each
 * note is a sine with a couple of quieter overtones that die away faster,
 * which is what makes it sound struck rather than buzzed.
 */
function playChime() {
  const context = getAudioContext();

  if (!context) {
    return;
  }

  const start = context.currentTime + 0.01;
  const master = context.createGain();
  master.gain.value = 0.2;
  master.connect(context.destination);

  const notes = [
    { frequency: 1174.66, offset: 0, ring: 0.35 },
    { frequency: 1567.98, offset: 0.12, ring: 0.95 },
  ];
  const partials = [
    { level: 1, ratio: 1 },
    { level: 0.22, ratio: 2 },
    { level: 0.06, ratio: 3.01 },
  ];

  for (const note of notes) {
    for (const partial of partials) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const at = start + note.offset;
      const ring = note.ring / partial.ratio;

      oscillator.type = "sine";
      oscillator.frequency.value = note.frequency * partial.ratio;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(partial.level, at + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + ring);

      oscillator.connect(gain).connect(master);
      oscillator.start(at);
      oscillator.stop(at + ring + 0.05);
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Marks                                                                       */
/* -------------------------------------------------------------------------- */

/** The four waves of the contactless symbol. */
export function ContactlessSymbol({
  className,
  strokeWidth = 2,
}: {
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth={strokeWidth}
      viewBox="0 0 21 24"
    >
      <path d="M5.45 9.11a4.5 4.5 0 0 1 0 5.78" />
      <path d="M8.51 6.54a8.5 8.5 0 0 1 0 10.92" />
      <path d="M11.58 3.97a12.5 12.5 0 0 1 0 16.07" />
      <path d="M14.64 1.39a16.5 16.5 0 0 1 0 21.21" />
    </svg>
  );
}

function CardChip() {
  const id = useId();

  return (
    <svg aria-hidden="true" className="w-[13cqw]" viewBox="0 0 40 30">
      <defs>
        <linearGradient id={id} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#f1dfae" />
          <stop offset="0.35" stopColor="#c9a65a" />
          <stop offset="0.6" stopColor="#f4e6bc" />
          <stop offset="1" stopColor="#b28a3e" />
        </linearGradient>
      </defs>
      <rect
        fill={`url(#${id})`}
        height="29"
        rx="5"
        stroke="rgb(0 0 0 / 0.25)"
        width="39"
        x="0.5"
        y="0.5"
      />
      <path
        d="M0.5 10h11.5M0.5 20h11.5M28 10h11.5M28 20h11.5M12 0.5v29M28 0.5v29M12 15h16"
        stroke="rgb(70 48 12 / 0.4)"
      />
    </svg>
  );
}

function NetworkMark({
  ink,
  network,
}: {
  ink: PaymentCard["ink"];
  network: CardNetwork;
}) {
  if (network === "mastercard") {
    return (
      <svg aria-hidden="true" className="w-[17cqw]" viewBox="0 0 38 24">
        <circle cx="12" cy="12" fill="#eb001b" r="12" />
        <circle cx="26" cy="12" fill="#f79e1b" r="12" />
        <path
          d="M19 2.25a12 12 0 0 1 0 19.5a12 12 0 0 1 0-19.5z"
          fill="#ff5f00"
        />
      </svg>
    );
  }

  if (network === "amex") {
    return (
      <span
        aria-hidden="true"
        className="flex flex-col items-center rounded-[0.6cqw] bg-[#016fd0] px-[1.4cqw] py-[1.3cqw] font-extrabold text-[2.9cqw] text-white leading-[0.95] tracking-[0.02em] shadow-[inset_0_0_0_0.3cqw_rgb(255_255_255/0.9)]"
      >
        <span>AMERICAN</span>
        <span>EXPRESS</span>
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "-skew-x-12 font-black text-[9.5cqw] leading-none tracking-[-0.03em]",
        ink === "light" ? "text-white" : "text-[#1a1f71]",
      )}
    >
      VISA
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Card face                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Light on the card: a faint band of sheen that drifts across as the card
 * tips, and a soft glare that follows the pointer.
 */
function CardSheen({ shine }: { shine?: CardShine }) {
  const centre = useMotionValue(0.5);
  const dark = useMotionValue(0);
  const x = shine?.x ?? centre;
  const y = shine?.y ?? centre;
  const sweep = useTransform(x, [0, 1], ["-10%", "10%"]);
  const sweepY = useTransform(y, [0, 1], ["-4%", "4%"]);
  const glareX = useTransform(x, [0, 1], ["-25%", "25%"]);
  const glareY = useTransform(y, [0, 1], ["-25%", "25%"]);

  return (
    <>
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-y-1/4 -left-1/2 w-[200%] bg-[linear-gradient(110deg,transparent_36%,rgb(255_255_255/0.035)_43%,rgb(255_255_255/0.09)_50%,rgb(255_255_255/0.035)_57%,transparent_64%)]"
        style={{ x: sweep, y: sweepY }}
      />
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute -top-1/2 -left-1/2 h-[200%] w-[200%] bg-[radial-gradient(circle_closest-side,rgb(255_255_255/0.12),rgb(255_255_255/0.05)_45%,transparent_80%)]"
        style={{ opacity: shine?.glare ?? dark, x: glareX, y: glareY }}
      />
    </>
  );
}

export function PaymentCardFace({
  card,
  className,
  shine,
  style,
}: {
  card: PaymentCard;
  className?: string;
  /** Moves the sheen and glare with the pointer. Static without it. */
  shine?: CardShine;
  style?: CSSProperties;
}) {
  const light = card.ink === "light";

  // The card sizes everything to its own width, so it reads the same at any size.
  return (
    <div className={cn("@container w-full", className)} style={style}>
      <div
        className={cn(
          "relative isolate aspect-[85.6/53.98] w-full select-none overflow-hidden rounded-[4.5cqw]",
          card.surfaceClassName,
          light ? "text-white" : "text-[#2b2418]",
        )}
      >
        {/* Grain, and a soft wash of light from the top left. */}
        <span
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[url('/textures/plastic-noise.webp')] bg-[length:160px_160px] opacity-25 mix-blend-overlay"
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[radial-gradient(120%_120%_at_0%_0%,rgb(255_255_255/0.08),transparent_60%),linear-gradient(to_bottom,transparent_60%,rgb(0_0_0/0.08))]"
        />

        <div className="flex h-full flex-col justify-between p-[6cqw]">
          <div className="flex items-start justify-between">
            <span
              className={cn(
                "font-medium text-[4.2cqw] leading-none tracking-[0.01em]",
                light ? "text-white/80" : "text-current/75",
              )}
            >
              {card.label}
            </span>
            <ContactlessSymbol
              className={cn(
                "w-[5cqw]",
                light ? "text-white/70" : "text-current/60",
              )}
              strokeWidth={2.2}
            />
          </div>

          <CardChip />

          <div className="flex items-end justify-between gap-[3cqw]">
            <div className="flex min-w-0 flex-col gap-[1.6cqw]">
              <span className="font-medium font-mono text-[4.6cqw] leading-none tracking-[0.06em]">
                •••• {card.last4}
              </span>
              <span
                className={cn(
                  "truncate font-medium text-[3.2cqw] uppercase leading-none tracking-[0.14em]",
                  light ? "text-white/60" : "text-current/60",
                )}
              >
                {card.holder}
              </span>
            </div>
            <NetworkMark ink={card.ink} network={card.network} />
          </div>
        </div>

        <CardSheen shine={shine} />

        {/* A thin bevel catches the light around the edge. */}
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 rounded-[inherit]",
            light
              ? "shadow-[inset_0_1px_0_rgb(255_255_255/0.18),inset_0_0_0_1px_rgb(255_255_255/0.08)]"
              : "shadow-[inset_0_1px_0_rgb(255_255_255/0.6),inset_0_0_0_1px_rgb(0_0_0/0.08)]",
          )}
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Reader                                                                      */
/* -------------------------------------------------------------------------- */

function StatusLights({ lit }: { lit: number }) {
  return (
    <div aria-hidden="true" className="flex items-center justify-center gap-3">
      {[0, 1, 2, 3].map((index) => {
        const on = index < lit;

        return (
          <span
            className="relative size-[7px] rounded-full bg-[#262626] shadow-[inset_0_1px_1px_rgb(0_0_0/0.8),0_1px_0_rgb(255_255_255/0.06)]"
            key={index}
          >
            <span
              className={cn(
                "absolute inset-0 rounded-full bg-[#5dff8f] shadow-[inset_0_-1px_1px_rgb(0_0_0/0.25)]",
                // Lights snap on, and cool off slowly.
                on
                  ? "opacity-100 transition-opacity duration-75"
                  : "opacity-0 transition-opacity duration-500",
              )}
            />
          </span>
        );
      })}
    </div>
  );
}

function ApprovedTick({ move }: { move: boolean }) {
  return (
    <motion.span
      animate={{ opacity: 1, transform: "scale(1)" }}
      className="grid size-7 shrink-0 place-items-center rounded-full bg-[#2fd36b] text-[#04210f]"
      initial={{ opacity: 0, transform: move ? "scale(0.85)" : "scale(1)" }}
      transition={{ duration: 0.22, ease: easeOut }}
    >
      <svg
        aria-hidden="true"
        className="size-4"
        fill="none"
        viewBox="0 0 24 24"
      >
        <motion.path
          animate={{ pathLength: 1 }}
          d="M5 12.5l4.5 4.5L19 7.5"
          initial={{ pathLength: move ? 0 : 1 }}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={3}
          transition={{ delay: 0.06, duration: 0.28, ease: easeOut }}
        />
      </svg>
    </motion.span>
  );
}

const thanksVariants = {
  hidden: { opacity: 0, transform: "translateY(6px)" },
  shown: { opacity: 1, transform: "translateY(0px)" },
};

/**
 * The reader's screen. It rests as a strip at the top of the reader, and
 * once paid it grows down over the contactless area to fill the reader.
 */
function ReaderScreen({
  appIcon,
  cadence,
  card,
  getStartedRef,
  move,
  note,
  onGetStarted,
  phase,
  plan,
  price,
}: {
  appIcon?: ReactNode;
  cadence?: string;
  card: PaymentCard;
  getStartedRef: RefObject<HTMLButtonElement | null>;
  move: boolean;
  note?: string;
  onGetStarted: () => void;
  phase: Phase;
  plan: string;
  price: string;
}) {
  const expanded = phase === "complete";
  const strip = phase === "approved" ? "approved" : expanded ? null : "price";
  const enter = {
    initial: { opacity: 0, transform: move ? "translateY(6px)" : "none" },
    animate: { opacity: 1, transform: "translateY(0px)" },
    exit: { opacity: 0, transform: move ? "translateY(-6px)" : "none" },
    transition: { duration: 0.2, ease: easeOut },
  };

  return (
    <div
      className={cn(
        "absolute inset-0 isolate overflow-hidden rounded-[14px] bg-[#080808] text-white shadow-[inset_0_1px_3px_rgb(0_0_0/0.9)] transition-[clip-path] duration-500 [transition-timing-function:cubic-bezier(0.77,0,0.175,1)] after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:bg-[linear-gradient(160deg,rgb(255_255_255/0.06),transparent_45%)] after:content-[''] motion-reduce:transition-none",
        expanded
          ? "delay-200 [clip-path:inset(0_0_0_0_round_14px)]"
          : "delay-150 [clip-path:inset(0_0_calc(100%_-_5.25rem)_0_round_14px)]",
      )}
    >
      <div aria-live="polite" className="sr-only" role="status">
        {expanded
          ? `Thanks for subscribing. You're on the ${plan}.`
          : phase === "approved"
            ? `Approved. Paid ${price} with ${networkNames[card.network]} ending ${card.last4}.`
            : phase === "reading"
              ? "Reading card"
              : ""}
      </div>

      <div className="relative h-[5.25rem] p-4">
        <AnimatePresence initial={false} mode="popLayout">
          {strip === "approved" ? (
            <motion.div
              className="flex h-full items-center gap-2.5"
              key="approved"
              {...enter}
            >
              <ApprovedTick move={move} />
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-medium text-[14px] leading-none">
                  Approved
                </span>
                <span className="truncate text-[12px] text-white/50 leading-none">
                  {price} · {networkNames[card.network]} •••• {card.last4}
                </span>
              </div>
            </motion.div>
          ) : strip === "price" ? (
            <motion.div
              className="flex h-full flex-col justify-center"
              key="price"
              {...enter}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="truncate font-medium text-[12px] text-white/55 leading-none">
                    {plan}
                  </span>
                  <span className="flex items-baseline gap-1">
                    <span className="font-number font-semibold text-[30px] leading-none tracking-[-0.02em]">
                      {price}
                    </span>
                    {cadence ? (
                      <span className="text-[12px] text-white/45">
                        {cadence}
                      </span>
                    ) : null}
                  </span>
                </div>
                {note ? (
                  <span className="shrink-0 rounded-full bg-white/[0.07] px-2 py-1 font-medium text-[10px] text-white/55 leading-none">
                    {note}
                  </span>
                ) : null}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {expanded ? (
          <motion.div
            animate="shown"
            className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center"
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            initial="hidden"
            key="thanks"
            transition={{
              delayChildren: move ? 0.38 : 0,
              staggerChildren: move ? 0.06 : 0,
            }}
          >
            {appIcon ? (
              <motion.span
                transition={{ duration: 0.3, ease: easeOut }}
                variants={thanksVariants}
              >
                {appIcon}
              </motion.span>
            ) : null}
            <motion.div
              className="flex flex-col gap-1.5"
              transition={{ duration: 0.3, ease: easeOut }}
              variants={thanksVariants}
            >
              <span className="font-medium text-[17px] leading-tight tracking-[-0.01em]">
                Thanks for subscribing
              </span>
              <span className="text-[13px] text-white/50 leading-tight">
                You&apos;re on the {plan}.
              </span>
            </motion.div>
            <motion.button
              className="mt-1 h-9 cursor-pointer rounded-full bg-white px-4 font-medium text-[#0a0a0a] text-[13px] outline-none transition-[background-color,scale] duration-150 [transition-timing-function:cubic-bezier(0.23,1,0.32,1)] hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080808] active:scale-[0.97]"
              onClick={onGetStarted}
              ref={getStartedRef}
              transition={{ duration: 0.3, ease: easeOut }}
              type="button"
              variants={thanksVariants}
            >
              Get started
            </motion.button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Deck                                                                        */
/* -------------------------------------------------------------------------- */

function DeckCard({
  card,
  depth,
  interactive,
  isFront,
  onPay,
  onSwipe,
  ref,
  total,
}: {
  card: PaymentCard;
  depth: number;
  interactive: boolean;
  isFront: boolean;
  onPay: (handle: CardHandle, velocity: { x: number; y: number }) => void;
  onSwipe: (direction: 1 | -1) => void;
  ref: (element: HTMLButtonElement | null) => void;
  total: number;
}) {
  const reduceMotion = useReducedMotion();
  const outerRef = useRef<HTMLDivElement>(null);
  const draggedRef = useRef(false);
  const draggingRef = useRef(false);
  const hoveringRef = useRef(false);
  /** Set from the moment this card is sent to the reader until it's back. */
  const busyRef = useRef(false);
  const axisRef = useRef<"x" | "y" | null>(null);

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  /** 0 resting in the wallet, 1 picked up. */
  const lift = useMotionValue(0);
  /** The card's own lean, on top of the sway from swiping it sideways. */
  const tilt = useMotionValue(0);
  const rotate = useTransform(
    () => tilt.get() + (Math.max(-240, Math.min(240, x.get())) / 240) * 9,
  );
  const scale = useTransform(lift, [0, 1], [1, 1.045]);
  const liftShadow = useTransform(lift, [0, 1], [0.2, 1]);

  // Under a mouse the card tips towards the pointer, and the light moves with it.
  const pointerX = useMotionValue(0.5);
  const pointerY = useMotionValue(0.5);
  const glareTarget = useMotionValue(0);
  const lightX = useSpring(pointerX, {
    damping: 26,
    mass: 0.5,
    stiffness: 260,
  });
  const lightY = useSpring(pointerY, {
    damping: 26,
    mass: 0.5,
    stiffness: 260,
  });
  const glare = useSpring(glareTarget, { damping: 30, stiffness: 200 });
  const rotateX = useTransform(lightY, [0, 1], [-POINTER_TILT, POINTER_TILT]);
  const rotateY = useTransform(lightX, [0, 1], [POINTER_TILT, -POINTER_TILT]);
  const shine = useRef<CardShine>({ glare, x: lightX, y: lightY }).current;

  const flatten = useCallback(() => {
    pointerX.set(0.5);
    pointerY.set(0.5);
    glareTarget.set(0);
  }, [glareTarget, pointerX, pointerY]);

  const handle = (): CardHandle | null =>
    outerRef.current ? { element: outerRef.current, lift, tilt, x, y } : null;

  const pose = useCallback(
    (hovered: boolean, velocity = { x: 0, y: 0 }) => {
      const target = hovered && !reduceMotion ? HOVER_POSE : REST_POSE;
      const spring = reduceMotion
        ? { duration: 0 }
        : { type: "spring" as const, duration: 0.45, bounce: 0.2 };

      animate(x, 0, { ...spring, velocity: velocity.x });
      animate(y, target.y, { ...spring, velocity: velocity.y });
      animate(tilt, target.tilt, spring);
      animate(lift, target.lift, {
        duration: reduceMotion ? 0 : 0.2,
        ease: easeOut,
      });
    },
    [lift, reduceMotion, tilt, x, y],
  );

  // A card sent to the back of the wallet leaves its hover lean behind.
  useEffect(() => {
    if (!isFront) {
      pose(false);
      flatten();
    }
  }, [flatten, isFront, pose]);

  // Once a payment is over, pick the hover lean back up if the pointer is still here.
  useEffect(() => {
    if (!interactive || !busyRef.current) {
      return;
    }

    busyRef.current = false;

    if (hoveringRef.current && isFront) {
      pose(true);
    }
  }, [interactive, isFront, pose]);

  function sendToReader(velocity: { x: number; y: number }) {
    const current = handle();

    if (!current) {
      return false;
    }

    busyRef.current = true;
    flatten();
    onPay(current, velocity);
    return true;
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType !== "mouse" || reduceMotion || !canLean()) {
      return;
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    const across = (event.clientX - bounds.left) / bounds.width;
    const down = (event.clientY - bounds.top) / bounds.height;

    pointerX.set(Math.min(Math.max(across, 0), 1));
    pointerY.set(Math.min(Math.max(down, 0), 1));
    glareTarget.set(1);
  }

  function canLean() {
    return isFront && interactive && !busyRef.current && !draggingRef.current;
  }

  function handleDragEnd(_: unknown, info: PanInfo) {
    const axis = axisRef.current;
    const { velocity } = info;

    // The click that ends a drag has already been ignored by now, so a
    // later Enter or Space still pays.
    draggedRef.current = false;
    draggingRef.current = false;

    if (
      interactive &&
      axis === "y" &&
      (y.get() < -56 || velocity.y < -500) &&
      sendToReader(velocity)
    ) {
      return;
    }

    if (axis === "x") {
      const offset = x.get();

      if (offset < -72 || velocity.x < -500) {
        onSwipe(1);
        pose(false, velocity);
        return;
      }

      if (offset > 72 || velocity.x > 500) {
        onSwipe(-1);
        pose(false, velocity);
        return;
      }
    }

    pose(hoveringRef.current, velocity);
  }

  const visible = depth < DECK_VISIBLE;

  return (
    <motion.div
      animate={{
        opacity: visible ? 1 : 0,
        transform: `translateY(${Math.min(depth, DECK_VISIBLE) * DECK_STEP_Y}px) scale(${1 - Math.min(depth, DECK_VISIBLE) * DECK_STEP_SCALE})`,
      }}
      className="absolute inset-x-0 top-0 mx-auto w-[var(--card-w)] origin-bottom"
      initial={false}
      ref={outerRef}
      style={{ zIndex: total - depth }}
      transition={
        reduceMotion
          ? { duration: 0 }
          : { type: "spring", duration: 0.45, bounce: 0.12 }
      }
    >
      <motion.button
        aria-hidden={!isFront}
        aria-label={`Pay with ${networkNames[card.network]} ${card.label} ending ${card.last4}`}
        className={cn(
          "relative block w-full rounded-[calc(var(--card-w)*0.045)] text-left outline-none focus-visible:ring-2 focus-visible:ring-grayscale-12 focus-visible:ring-offset-4 focus-visible:ring-offset-grayscale-1 dark:focus-visible:ring-offset-grayscale-2",
          isFront && interactive
            ? "cursor-grab active:cursor-grabbing"
            : "cursor-default",
        )}
        drag={isFront && interactive}
        dragConstraints={{ bottom: 0, left: -1000, right: 1000, top: -1000 }}
        dragDirectionLock
        dragElastic={0.18}
        dragMomentum={false}
        inert={!isFront}
        onClick={() => {
          if (draggedRef.current || !interactive) {
            return;
          }

          sendToReader({ x: 0, y: 0 });
        }}
        onDirectionLock={(axis) => {
          axisRef.current = axis;
        }}
        onDragEnd={handleDragEnd}
        onDragStart={() => {
          draggedRef.current = true;
          draggingRef.current = true;
          flatten();
          animate(lift, 1, { duration: 0.18, ease: easeOut });
        }}
        onHoverEnd={() => {
          hoveringRef.current = false;
          flatten();

          if (canLean()) {
            pose(false);
          }
        }}
        onHoverStart={() => {
          hoveringRef.current = true;

          if (canLean()) {
            pose(true);
          }
        }}
        onPointerDown={() => {
          draggedRef.current = false;
          axisRef.current = null;
        }}
        onPointerMove={handlePointerMove}
        ref={ref}
        style={{ rotate, scale, x, y }}
        tabIndex={isFront ? 0 : -1}
        type="button"
      >
        {/* Card and shadows tip together, so they never come apart at the edge. */}
        <motion.div
          className="relative rounded-[inherit]"
          style={{ rotateX, rotateY, transformPerspective: 900 }}
        >
          {/* Resting shadow, and a softer, wider one when picked up. */}
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-[inherit] shadow-[0_1px_2px_rgb(0_0_0/0.18),0_4px_10px_-2px_rgb(0_0_0/0.18)]"
          />
          <motion.span
            aria-hidden="true"
            className="absolute inset-0 rounded-[inherit] shadow-[0_24px_40px_-12px_rgb(0_0_0/0.45),0_10px_16px_-8px_rgb(0_0_0/0.3)]"
            style={{ opacity: liftShadow }}
          />
          <PaymentCardFace card={card} shine={shine} />
          <motion.span
            animate={{ opacity: Math.min(depth, DECK_VISIBLE) * 0.12 }}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] bg-black"
            initial={false}
            transition={{ duration: 0.3, ease: easeOut }}
          />
        </motion.div>
      </motion.button>
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/* Root                                                                        */
/* -------------------------------------------------------------------------- */

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

export function ContactlessPayment({
  appIcon,
  cadence,
  cards,
  className,
  hint,
  note,
  onGetStarted,
  onPaid,
  plan,
  price,
  sound = true,
}: ContactlessPaymentProps) {
  const reduceMotion = useReducedMotion();
  const move = !reduceMotion;
  const [active, setActive] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [lit, setLit] = useState(0);
  const phaseRef = useRef<Phase>("idle");
  const mountedRef = useRef(true);
  const targetRef = useRef<HTMLDivElement>(null);
  const deckRef = useRef<HTMLElement>(null);
  const buttonsRef = useRef(new Map<string, HTMLButtonElement>());
  const refocusRef = useRef(false);
  const soundRef = useRef(sound);
  const walletRef = useRef<HTMLDivElement>(null);
  const getStartedRef = useRef<HTMLButtonElement>(null);
  const paidCardRef = useRef<CardHandle | null>(null);
  /** Where focus should go when the wallet hides, and when it comes back. */
  const focusNextRef = useRef<"thanks" | "card" | null>(null);
  const [readerShift, setReaderShift] = useState(0);

  const count = cards.length;
  const activeCard = cards[active];
  const interactive = phase === "idle";
  const walletHidden = phase === "complete" || phase === "resetting";

  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const go = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const cycle = useCallback(
    (direction: 1 | -1) => {
      if (phaseRef.current !== "idle") {
        return;
      }

      const deck = deckRef.current;
      refocusRef.current = Boolean(
        deck && document.activeElement && deck.contains(document.activeElement),
      );
      setActive((current) => (current + direction + count) % count);
    },
    [count],
  );

  // Keep focus on the front card as the deck turns under the keyboard.
  useEffect(() => {
    if (!refocusRef.current) {
      return;
    }

    refocusRef.current = false;
    buttonsRef.current.get(cards[active].id)?.focus({ preventScroll: true });
  }, [active, cards]);

  const pay = useCallback(
    async (handle: CardHandle, velocity: { x: number; y: number }) => {
      const target = targetRef.current;

      if (phaseRef.current !== "idle" || !target) {
        return;
      }

      const card = cards[active];
      const from = handle.element.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);

      // Waking the audio inside the tap lets the chime play later on.
      if (soundRef.current) {
        getAudioContext();
      }

      go("presenting");

      // Rise, turn and arrive together, in one move. A tap glides off from
      // still; a flick carries its speed into the same move.
      const flicked = velocity.x !== 0 || velocity.y !== 0;
      const glide = (value: MotionValue<number>, to: number, speed = 0) => {
        if (!move) {
          value.set(to);
          return;
        }

        animate(
          value,
          to,
          flicked
            ? {
                type: "spring",
                duration: FLIGHT_SECONDS,
                bounce: 0,
                velocity: speed,
              }
            : { duration: FLIGHT_SECONDS, ease: easeInOut },
        );
      };

      glide(handle.x, dx, velocity.x);
      glide(handle.y, dy, velocity.y);
      glide(handle.tilt, LANDING_TILT);
      glide(handle.lift, LANDING_LIFT);

      await wait(move ? FLIGHT_SECONDS * 1000 : 120);

      if (!mountedRef.current) {
        return;
      }

      go("reading");

      for (let light = 1; light <= 4; light += 1) {
        setLit(light);
        await wait(LIGHT_STEP);
      }

      if (!mountedRef.current) {
        return;
      }

      go("approved");

      if (soundRef.current) {
        playChime();
      }

      onPaid?.(card);

      await wait(1000);

      if (!mountedRef.current) {
        return;
      }

      // The cards fade away, the reader settles into the middle, and its
      // screen grows to fill it with a thank-you.
      const wallet = walletRef.current;
      paidCardRef.current = handle;
      focusNextRef.current =
        wallet &&
        document.activeElement &&
        wallet.contains(document.activeElement)
          ? "thanks"
          : null;
      setReaderShift((wallet?.offsetHeight ?? 0) / 2);
      setLit(0);
      go("complete");
    },
    [active, cards, go, move, onPaid],
  );

  const startOver = useCallback(async () => {
    if (phaseRef.current !== "complete") {
      return;
    }

    onGetStarted?.();
    focusNextRef.current =
      document.activeElement === getStartedRef.current ? "card" : null;
    go("resetting");

    // Put the paid card back in the wallet while nobody can see it.
    const handle = paidCardRef.current;

    if (handle) {
      handle.x.set(0);
      handle.y.set(0);
      handle.tilt.set(0);
      handle.lift.set(0);
    }

    await wait(move ? 550 : 0);

    if (mountedRef.current) {
      go("idle");
    }
  }, [go, move, onGetStarted]);

  useEffect(() => {
    if (phase === "complete" && focusNextRef.current === "thanks") {
      focusNextRef.current = null;
      getStartedRef.current?.focus({ preventScroll: true });
    }

    if (phase === "idle" && focusNextRef.current === "card") {
      focusNextRef.current = null;
      buttonsRef.current.get(cards[active].id)?.focus({ preventScroll: true });
    }
  }, [active, cards, phase]);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      cycle(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      cycle(-1);
    }
  }

  return (
    <div
      className={cn(
        "relative flex w-full flex-col items-center [--card-w:18rem] max-[440px]:[--card-w:15.5rem]",
        className,
      )}
    >
      {/* The reader. */}
      <motion.div
        animate={{ y: walletHidden ? readerShift : 0 }}
        className="relative z-10 rounded-[30px] bg-[#141414] p-3.5 shadow-[0_30px_50px_-24px_rgb(0_0_0/0.55),0_12px_20px_-12px_rgb(0_0_0/0.35),inset_0_1px_0_rgb(255_255_255/0.08),inset_0_0_0_1px_rgb(255_255_255/0.04)] before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-[url('/textures/plastic-noise.webp')] before:bg-[length:180px_180px] before:opacity-30 before:mix-blend-overlay before:content-['']"
        initial={false}
        transition={{
          delay: phase === "complete" ? 0.2 : 0,
          duration: move ? 0.55 : 0,
          ease: easeInOut,
        }}
      >
        <div className="relative flex flex-col gap-3.5">
          <div className="pt-1">
            <StatusLights lit={lit} />
          </div>

          <div className="relative flex flex-col gap-3.5">
            {/* Room for the screen at rest; it lies over everything below. */}
            <div aria-hidden="true" className="h-[5.25rem]" />

            <div
              className={cn(
                "relative grid h-[calc(var(--card-w)*0.6306+1.25rem)] w-[calc(var(--card-w)+1.25rem)] place-items-center rounded-[20px] bg-[radial-gradient(circle_at_50%_40%,#1d1d1d,#111)] shadow-[inset_0_1px_3px_rgb(0_0_0/0.8),inset_0_0_0_1px_rgb(255_255_255/0.03),0_1px_0_rgb(255_255_255/0.06)] transition-opacity duration-300",
                phase === "complete" ? "opacity-0" : "opacity-100",
              )}
              ref={targetRef}
            >
              <ContactlessSymbol
                className="relative h-14 w-12 text-[#3a3a3a] drop-shadow-[0_1px_0_rgb(255_255_255/0.05)]"
                strokeWidth={1.8}
              />
            </div>

            <ReaderScreen
              appIcon={appIcon}
              cadence={cadence}
              card={activeCard}
              getStartedRef={getStartedRef}
              move={move}
              note={note}
              onGetStarted={startOver}
              phase={phase}
              plan={plan}
              price={price}
            />
          </div>
        </div>
      </motion.div>

      {/* The wallet. */}
      <motion.div
        animate={{
          opacity: walletHidden ? 0 : 1,
          transform:
            walletHidden && move ? "translateY(8px)" : "translateY(0px)",
        }}
        className={cn(
          "relative z-20 flex w-full flex-col items-center pt-12",
          walletHidden && "pointer-events-none",
        )}
        inert={walletHidden}
        initial={false}
        ref={walletRef}
        transition={{
          delay: phase === "idle" ? 0.05 : 0,
          duration: 0.3,
          ease: easeOut,
        }}
      >
        <section
          aria-label="Saved cards"
          aria-roledescription="carousel"
          className="relative h-[calc(var(--card-w)*0.6306+2.5rem)] w-full"
          onKeyDown={handleKeyDown}
          ref={deckRef}
        >
          {cards.map((card, index) => {
            const depth = (index - active + count) % count;

            return (
              <DeckCard
                card={card}
                depth={depth}
                interactive={interactive}
                isFront={depth === 0}
                key={card.id}
                onPay={pay}
                onSwipe={cycle}
                ref={(element) => {
                  if (element) {
                    buttonsRef.current.set(card.id, element);
                  } else {
                    buttonsRef.current.delete(card.id);
                  }
                }}
                total={count}
              />
            );
          })}
        </section>

        <div className="mt-1 flex w-[var(--card-w)] items-center justify-between gap-3">
          <button
            aria-label="Previous card"
            className="grid size-8 shrink-0 place-items-center rounded-full border border-grayscale-4 bg-grayscale-1 text-grayscale-11 transition-[background-color,color,transform] duration-150 [transition-timing-function:cubic-bezier(0.23,1,0.32,1)] hover:bg-grayscale-3 hover:text-grayscale-12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grayscale-7 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50 dark:bg-grayscale-3 dark:hover:bg-grayscale-4"
            disabled={!interactive}
            onClick={() => cycle(-1)}
            type="button"
          >
            <CaretLeftIcon size={14} weight="bold" />
          </button>

          <div className="flex min-w-0 flex-1 flex-col items-center gap-2">
            <div className="grid w-full place-items-center">
              <AnimatePresence initial={false} mode="popLayout">
                <motion.p
                  animate={{ opacity: 1, transform: "translateY(0px)" }}
                  className="col-start-1 row-start-1 truncate font-medium text-grayscale-12 text-xs"
                  exit={{
                    opacity: 0,
                    transform: move ? "translateY(-4px)" : "none",
                  }}
                  initial={{
                    opacity: 0,
                    transform: move ? "translateY(4px)" : "none",
                  }}
                  key={activeCard.id}
                  transition={{ duration: 0.18, ease: easeOut }}
                >
                  {networkNames[activeCard.network]} {activeCard.label}{" "}
                  <span className="font-mono text-grayscale-10">
                    •••• {activeCard.last4}
                  </span>
                </motion.p>
              </AnimatePresence>
            </div>
            <div className="flex items-center gap-1.5">
              {cards.map((card, index) => (
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 rounded-full transition-colors duration-200",
                    index === active ? "bg-grayscale-12" : "bg-grayscale-6",
                  )}
                  key={card.id}
                />
              ))}
            </div>
          </div>

          <button
            aria-label="Next card"
            className="grid size-8 shrink-0 place-items-center rounded-full border border-grayscale-4 bg-grayscale-1 text-grayscale-11 transition-[background-color,color,transform] duration-150 [transition-timing-function:cubic-bezier(0.23,1,0.32,1)] hover:bg-grayscale-3 hover:text-grayscale-12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grayscale-7 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50 dark:bg-grayscale-3 dark:hover:bg-grayscale-4"
            disabled={!interactive}
            onClick={() => cycle(1)}
            type="button"
          >
            <CaretRightIcon size={14} weight="bold" />
          </button>
        </div>

        {hint ? (
          <p className="mt-6 text-center text-grayscale-9 text-xs">{hint}</p>
        ) : null}
      </motion.div>
    </div>
  );
}
