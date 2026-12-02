"use client";

import {
  CheckCircleIcon,
  CircleNotchIcon,
} from "@phosphor-icons/react/dist/ssr";
import {
  AnimatePresence,
  animate as animateElement,
  motion,
  useReducedMotion,
} from "motion/react";
import {
  type ComponentPropsWithoutRef,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/helpers/classname-helper";

export type ReceiptPrinterStage = "processing" | "printing" | "complete";
export type ReceiptFeedMotion = "smooth" | "stepped";

export type ReceiptPrinterRootProps = Omit<
  ComponentPropsWithoutRef<"section">,
  "children"
> & {
  /** Disables all stage transitions when false. */
  animate?: boolean;
  children: ReactNode;
  /** Controls whether the paper feeds continuously or one line at a time. */
  feedMotion?: ReceiptFeedMotion;
  /** How fast the paper leaves the printer, in pixels per second. Longer receipts take longer to print. */
  feedSpeed?: number;
  /** Called once the receipt has fully left the printer. Move to `complete` here. */
  onPrinted?: () => void;
  /** Plays a synthesized thermal-printer sound while the paper feeds. */
  sound?: boolean;
  /** Current state of the printer. */
  stage: ReceiptPrinterStage;
};

export type ReceiptPrinterMachineProps = ComponentPropsWithoutRef<"div">;
export type ReceiptPrinterHeaderProps = ComponentPropsWithoutRef<"div">;
export type ReceiptPrinterScreenProps = ComponentPropsWithoutRef<"div">;
export type ReceiptPrinterOutputProps = ComponentPropsWithoutRef<"div">;
export type ReceiptPrinterPaperProps = ComponentPropsWithoutRef<"article">;

export type ReceiptPrinterStatusProps = Omit<
  ComponentPropsWithoutRef<"div">,
  "children"
> & {
  /** Custom status content. Defaults to a label derived from the current stage. */
  children?: ReactNode;
};

export type ReceiptPrinterBarcodeProps = Omit<
  ComponentPropsWithoutRef<"svg">,
  "children" | "height" | "width"
> & {
  /** Bar height in pixels. */
  height?: number;
  /** Width of the thinnest bar in pixels. */
  moduleWidth?: number;
  /** Text to encode as a Code 128 barcode. Printable ASCII only. */
  value: string;
};

type ReceiptPrinterContextValue = {
  animate: boolean;
  feedMotion: ReceiptFeedMotion;
  feedSpeed: number;
  isFeeding: boolean;
  onFeedEnd: () => void;
  onFeedStart: () => void;
  shouldMove: boolean;
  sound: boolean;
  stage: ReceiptPrinterStage;
};

type FeedAnimation = ReturnType<typeof animateElement>;

const ReceiptPrinterContext = createContext<ReceiptPrinterContextValue | null>(
  null,
);

const easeOut = [0.23, 1, 0.32, 1] as const;
const easeInOut = [0.77, 0, 0.175, 1] as const;
/** Each line feed speeds up and slows down like a stepper motor. */
const lineFeedEase = [0.45, 0, 0.55, 1] as const;

const receiptToothCount = 40;
const receiptToothDepth = 4;
const receiptToothPoints = Array.from(
  { length: receiptToothCount * 2 },
  (_, index) => {
    const x = 100 - ((index + 1) * 100) / (receiptToothCount * 2);
    const y = index % 2 === 0 ? "100%" : `calc(100% - ${receiptToothDepth}px)`;

    return `${x}% ${y}`;
  },
).join(", ");
const receiptClipPath = `polygon(0 0, 100% 0, 100% calc(100% - ${receiptToothDepth}px), ${receiptToothPoints})`;

/** The paper waits inside the printer with 2px peeking out of the slot. */
const hiddenPaperTransform = "translateY(calc(-100% + 2px))";
const visiblePaperTransform = "translateY(0%)";

/** Roughly how far the paper moves on each line feed. */
const lineFeedHeight = 40;
/** Share of each line feed spent moving. The rest is a pause. */
const lineFeedMoveRatio = 0.7;
const minimumFeedDuration = 0.5;

const statusLabels: Record<ReceiptPrinterStage, ReactNode> = {
  processing: "Processing your order",
  printing: "Printing your receipt",
  complete: "Order complete",
};

const machineClassName =
  "relative isolate w-full overflow-hidden rounded-[var(--printer-radius)] border border-grayscale-12 bg-[color-mix(in_oklab,var(--color-grayscale-11)_30%,var(--color-grayscale-12))] p-[var(--printer-inset)] pb-8 shadow-[0_20px_36px_-20px_color-mix(in_oklab,var(--color-grayscale-12)_55%,transparent),0_6px_14px_-8px_color-mix(in_oklab,var(--color-grayscale-12)_24%,transparent),inset_0_1px_0_color-mix(in_oklab,var(--color-grayscale-1)_14%,transparent),inset_0_-1px_0_color-mix(in_oklab,var(--color-grayscale-12)_55%,transparent)] [--printer-inner-radius:calc(var(--printer-radius)_-_var(--printer-inset))] [--printer-inset:0.75rem] [--printer-radius:1.5rem] before:pointer-events-none before:absolute before:inset-0 before:z-0 before:rounded-[inherit] before:bg-[url('/textures/plastic-noise.webp')] before:bg-[length:180px_180px] before:bg-repeat before:opacity-30 before:mix-blend-multiply before:content-[''] dark:border-grayscale-3 dark:bg-grayscale-4 dark:shadow-[0_20px_36px_-20px_color-mix(in_oklab,var(--color-grayscale-3)_55%,transparent),0_6px_14px_-8px_color-mix(in_oklab,var(--color-grayscale-3)_24%,transparent),inset_0_1px_0_color-mix(in_oklab,var(--color-grayscale-12)_14%,transparent),inset_0_-1px_0_color-mix(in_oklab,var(--color-grayscale-3)_55%,transparent)]";

function useReceiptPrinter(component: string) {
  const context = useContext(ReceiptPrinterContext);

  if (!context) {
    throw new Error(`${component} must be used inside ReceiptPrinter.Root.`);
  }

  return context;
}

/* -------------------------------------------------------------------------- */
/* Paper feed                                                                  */
/* -------------------------------------------------------------------------- */

type FeedSegment = { duration: number; start: number };

type FeedPlan = {
  duration: number;
  ease: typeof easeInOut | typeof lineFeedEase;
  /** When the motor is running, in seconds from the start of the feed. */
  segments: FeedSegment[];
  times?: number[];
  transforms: string[];
};

/** Plans a feed that takes longer for longer receipts, like a real printer. */
function planFeed(
  paperHeight: number,
  feedMotion: ReceiptFeedMotion,
  feedSpeed: number,
): FeedPlan {
  const duration = Math.max(
    minimumFeedDuration,
    paperHeight / Math.max(feedSpeed, 1),
  );

  if (feedMotion === "smooth") {
    return {
      duration,
      ease: easeInOut,
      segments: [{ duration, start: 0 }],
      transforms: [hiddenPaperTransform, visiblePaperTransform],
    };
  }

  const lineCount = Math.max(2, Math.round(paperHeight / lineFeedHeight));
  const transforms = [hiddenPaperTransform];
  const times = [0];
  const segments: FeedSegment[] = [];

  for (let line = 0; line < lineCount; line += 1) {
    const isLastLine = line === lineCount - 1;
    const start = line / lineCount;
    const end = isLastLine ? 1 : start + lineFeedMoveRatio / lineCount;
    const position = `translateY(${-100 + (100 * (line + 1)) / lineCount}%)`;

    // Move to the next line, then hold until the next line starts.
    transforms.push(position);
    times.push(end);
    segments.push({
      duration: (end - start) * duration,
      start: start * duration,
    });

    if (!isLastLine) {
      transforms.push(position);
      times.push((line + 1) / lineCount);
    }
  }

  return { duration, ease: lineFeedEase, segments, times, transforms };
}

/* -------------------------------------------------------------------------- */
/* Sound                                                                       */
/* -------------------------------------------------------------------------- */

let sharedAudioContext: AudioContext | null = null;
const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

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

function getNoiseBuffer(context: BaseAudioContext) {
  const cached = noiseBuffers.get(context);

  if (cached) {
    return cached;
  }

  const buffer = context.createBuffer(
    1,
    context.sampleRate,
    context.sampleRate,
  );
  const data = buffer.getChannelData(0);

  for (let index = 0; index < data.length; index += 1) {
    data[index] = Math.random() * 2 - 1;
  }

  noiseBuffers.set(context, buffer);

  return buffer;
}

/**
 * A thermal printer is a rasp of paper over the print head plus the whine of
 * the stepper motor. Both only sound while the paper is moving.
 */
export function scheduleReceiptPrinterSound(
  context: BaseAudioContext,
  segments: FeedSegment[],
  startAt = context.currentTime,
) {
  const lastSegment = segments.at(-1);

  if (!lastSegment) {
    return () => {};
  }

  const end = startAt + lastSegment.start + lastSegment.duration;
  const volume = 0.32;
  const silent = 0.0001;

  const output = context.createGain();
  output.gain.setValueAtTime(silent, startAt);
  output.connect(context.destination);

  // Paper rasp: looping noise, chopped by the print head firing.
  const noise = context.createBufferSource();
  noise.buffer = getNoiseBuffer(context);
  noise.loop = true;
  const rasp = context.createBiquadFilter();
  rasp.type = "bandpass";
  rasp.frequency.value = 3400;
  rasp.Q.value = 0.9;
  const raspGain = context.createGain();
  raspGain.gain.value = 0.55;
  const printHead = context.createOscillator();
  printHead.type = "square";
  printHead.frequency.value = 140;
  const printHeadDepth = context.createGain();
  printHeadDepth.gain.value = 0.3;
  printHead.connect(printHeadDepth).connect(raspGain.gain);
  noise.connect(rasp).connect(raspGain).connect(output);

  // Stepper motor: a soft square-wave whine.
  const motor = context.createOscillator();
  motor.type = "square";
  const motorTone = context.createBiquadFilter();
  motorTone.type = "lowpass";
  motorTone.frequency.value = 1600;
  const motorGain = context.createGain();
  motorGain.gain.value = 0.08;
  motor.connect(motorTone).connect(motorGain).connect(output);

  for (const segment of segments) {
    const segmentStart = startAt + segment.start;
    const segmentEnd = segmentStart + segment.duration;
    const fade = Math.min(0.012, segment.duration / 4);

    output.gain.setValueAtTime(silent, segmentStart);
    output.gain.exponentialRampToValueAtTime(volume, segmentStart + fade);
    output.gain.setValueAtTime(volume, segmentEnd - fade);
    output.gain.exponentialRampToValueAtTime(silent, segmentEnd);

    // The motor pitch rises and falls as each line feed speeds up and slows.
    motor.frequency.setValueAtTime(380, segmentStart);
    motor.frequency.linearRampToValueAtTime(
      560,
      segmentStart + segment.duration / 2,
    );
    motor.frequency.linearRampToValueAtTime(420, segmentEnd);
  }

  const sources = [noise, printHead, motor];

  for (const source of sources) {
    source.start(startAt);
    source.stop(end + 0.05);
  }

  return () => {
    const now = context.currentTime;

    output.gain.cancelScheduledValues(now);
    output.gain.setValueAtTime(silent, now);

    for (const source of sources) {
      try {
        source.stop(now + 0.02);
      } catch {
        // Already stopped.
      }
    }
  };
}

/* -------------------------------------------------------------------------- */
/* Barcode                                                                     */
/* -------------------------------------------------------------------------- */

/** Bar and space widths for Code 128 symbols 0–106. */
const code128Patterns =
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112".split(
    " ",
  );
const code128StartB = 104;
const code128Stop = 106;

/** Encodes text as Code 128 (set B). Characters outside printable ASCII are dropped. */
export function encodeCode128(value: string) {
  const symbols = [code128StartB];

  for (const character of value) {
    const symbol = character.charCodeAt(0) - 32;

    if (symbol >= 0 && symbol <= 95) {
      symbols.push(symbol);
    }
  }

  const checksum =
    symbols.reduce(
      (sum, symbol, position) => sum + symbol * Math.max(position, 1),
      0,
    ) % 103;

  symbols.push(checksum, code128Stop);

  return symbols.flatMap((symbol) =>
    Array.from(code128Patterns[symbol], Number),
  );
}

/* -------------------------------------------------------------------------- */
/* Components                                                                  */
/* -------------------------------------------------------------------------- */

function ReceiptPrinterRoot({
  "aria-label": ariaLabel = "Receipt printer",
  animate = true,
  children,
  className,
  feedMotion = "stepped",
  feedSpeed = 230,
  onPrinted,
  sound = false,
  stage,
  ...props
}: ReceiptPrinterRootProps) {
  const shouldReduceMotion = useReducedMotion();
  const [isFeeding, setIsFeeding] = useState(false);

  useEffect(() => {
    // Turning sound on is usually a click, which lets the browser start audio.
    if (sound) {
      getAudioContext();
    }
  }, [sound]);

  const context: ReceiptPrinterContextValue = {
    animate,
    feedMotion,
    feedSpeed,
    isFeeding,
    onFeedEnd: () => {
      setIsFeeding(false);
      onPrinted?.();
    },
    onFeedStart: () => setIsFeeding(true),
    shouldMove: animate && !shouldReduceMotion,
    sound,
    stage,
  };

  return (
    <ReceiptPrinterContext.Provider value={context}>
      <section
        aria-label={ariaLabel}
        className={cn(
          "relative isolate flex w-full max-w-sm flex-col items-center",
          className,
        )}
        data-feeding={isFeeding ? "" : undefined}
        data-stage={stage}
        {...props}
      >
        {children}
      </section>
    </ReceiptPrinterContext.Provider>
  );
}

function ReceiptPrinterMachine({
  children,
  className,
  ...props
}: ReceiptPrinterMachineProps) {
  const { isFeeding, shouldMove } = useReceiptPrinter("ReceiptPrinter.Machine");
  const machineRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const machine = machineRef.current;

    if (!isFeeding || !shouldMove || !machine) {
      return;
    }

    // The motor makes the whole printer hum while the paper moves.
    const hum = machine.animate(
      [
        { transform: "translateY(0px)" },
        { transform: "translateY(-0.6px)" },
        { transform: "translateY(0.4px)" },
        { transform: "translateY(-0.3px)" },
        { transform: "translateY(0px)" },
      ],
      { duration: 110, easing: "linear", iterations: Number.POSITIVE_INFINITY },
    );

    return () => hum.cancel();
  }, [isFeeding, shouldMove]);

  return (
    <div
      className={cn(machineClassName, className)}
      ref={machineRef}
      {...props}
    >
      {children}
      <div
        aria-hidden="true"
        className="absolute inset-x-6 bottom-[var(--printer-inset)] z-40 h-2 rounded-[0.25rem] border border-grayscale-12 bg-grayscale-12 shadow-inner shadow-grayscale-12 dark:border-grayscale-1 dark:bg-grayscale-1 dark:shadow-grayscale-1"
      />
    </div>
  );
}

function ReceiptPrinterHeader({
  children,
  className,
  ...props
}: ReceiptPrinterHeaderProps) {
  return (
    <div
      className={cn(
        "relative z-10 flex h-11 items-start justify-between",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

function ReceiptPrinterScreen({
  children,
  className,
  ...props
}: ReceiptPrinterScreenProps) {
  return (
    <div
      className={cn(
        "relative z-10 isolate overflow-hidden rounded-[var(--printer-inner-radius)] border border-grayscale-12 bg-grayscale-12 p-4 text-grayscale-1 shadow-inner shadow-grayscale-12/80 after:pointer-events-none after:absolute after:inset-0 after:z-20 after:rounded-[inherit] after:shadow-[inset_0_0_24px_4px_color-mix(in_oklab,var(--color-grayscale-12)_52%,transparent)] after:content-[''] dark:border-grayscale-1 dark:bg-grayscale-2 dark:text-grayscale-12 dark:shadow-grayscale-1/80 dark:after:shadow-[inset_0_0_24px_4px_color-mix(in_oklab,var(--color-grayscale-1)_52%,transparent)]",
        className,
      )}
      {...props}
    >
      <div className="relative z-10">{children}</div>
    </div>
  );
}

function StatusIndicator({
  animate,
  move,
  stage,
}: {
  animate: boolean;
  move: boolean;
  stage: ReceiptPrinterStage;
}) {
  const isComplete = stage === "complete";
  const hidden = {
    opacity: animate ? 0 : 1,
    transform: move ? "scale(0.95)" : "scale(1)",
  };

  return (
    <span
      aria-hidden="true"
      className="relative grid size-5 shrink-0 place-items-center"
    >
      <AnimatePresence initial={false} mode="sync">
        <motion.span
          animate={{ opacity: 1, transform: "scale(1)" }}
          className={cn(
            "col-start-1 row-start-1 grid place-items-center",
            isComplete
              ? "text-green-9"
              : "text-grayscale-8 dark:text-grayscale-11",
          )}
          exit={hidden}
          initial={hidden}
          key={isComplete ? "complete" : "working"}
          transition={{ duration: animate ? 0.16 : 0, ease: easeOut }}
        >
          {isComplete ? (
            <CheckCircleIcon size={18} weight="fill" />
          ) : (
            <CircleNotchIcon
              // With reduced motion a still spinner looks frozen, so it pulses instead.
              className={cn(
                animate && "animate-spin motion-reduce:animate-pulse",
              )}
              size={18}
              weight="bold"
            />
          )}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function ReceiptPrinterStatus({
  children,
  className,
  ...props
}: ReceiptPrinterStatusProps) {
  const { animate, shouldMove, stage } = useReceiptPrinter(
    "ReceiptPrinter.Status",
  );
  const label = children ?? statusLabels[stage];
  const hidden = (offset: number) => ({
    opacity: animate ? 0 : 1,
    transform: shouldMove ? `translateY(${offset}px)` : "translateY(0px)",
  });

  return (
    <div
      className={cn("flex min-w-0 items-center gap-2", className)}
      {...props}
    >
      <StatusIndicator animate={animate} move={shouldMove} stage={stage} />
      {/* Screen readers hear only the current label, not the crossfade. */}
      <span className="sr-only" role="status">
        {label}
      </span>
      <div aria-hidden="true" className="grid min-w-0 flex-1 items-center">
        <AnimatePresence initial={false} mode="sync">
          <motion.div
            animate={{ opacity: 1, transform: "translateY(0px)" }}
            className="col-start-1 row-start-1 truncate font-medium text-grayscale-8 text-xs leading-none dark:text-grayscale-11"
            exit={hidden(-4)}
            initial={hidden(4)}
            key={stage}
            transition={{ duration: animate ? 0.18 : 0, ease: easeOut }}
          >
            {label}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function ReceiptPrinterPaper({
  children,
  className,
  style,
  ...props
}: ReceiptPrinterPaperProps) {
  return (
    <article
      className={cn(
        "relative z-10 min-h-80 bg-grayscale-1 bg-[url('/textures/receipt-paper.webp')] bg-cover px-6 pt-7 pb-8 font-mono text-grayscale-12 bg-blend-soft-light dark:bg-grayscale-12 dark:text-grayscale-1",
        className,
      )}
      style={{ clipPath: receiptClipPath, ...style }}
      {...props}
    >
      {children}
    </article>
  );
}

function ReceiptPrinterBarcode({
  className,
  height = 28,
  moduleWidth = 1,
  value,
  ...props
}: ReceiptPrinterBarcodeProps) {
  const { path, width } = useMemo(() => {
    let x = 0;
    let d = "";

    encodeCode128(value).forEach((barWidth, index) => {
      // Even positions are bars, odd positions are the spaces between them.
      if (index % 2 === 0) {
        d += `M${x} 0h${barWidth}v1h-${barWidth}z`;
      }

      x += barWidth;
    });

    return { path: d, width: x };
  }, [value]);

  return (
    <svg
      aria-hidden="true"
      className={cn("mx-auto block", className)}
      fill="currentColor"
      height={height}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      viewBox={`0 0 ${width} 1`}
      width={width * moduleWidth}
      {...props}
    >
      <path d={path} />
    </svg>
  );
}

function ReceiptPrinterOutput({
  children,
  className,
  ...props
}: ReceiptPrinterOutputProps) {
  const {
    animate,
    feedMotion,
    feedSpeed,
    onFeedEnd,
    onFeedStart,
    shouldMove,
    sound,
    stage,
  } = useReceiptPrinter("ReceiptPrinter.Output");
  const feedRef = useRef<HTMLDivElement>(null);
  const swayRef = useRef<HTMLDivElement>(null);
  const feedAnimation = useRef<FeedAnimation | null>(null);
  const stopSound = useRef<(() => void) | null>(null);
  const feedId = useRef(0);
  // After mount the paper is moved imperatively, so React only sets where it starts.
  const [initialPaperStyle] = useState(() =>
    stage === "complete"
      ? { opacity: 1, transform: visiblePaperTransform }
      : { opacity: 0, transform: hiddenPaperTransform },
  );
  const isReceiptVisible = stage !== "processing";

  function stopFeed() {
    feedId.current += 1;
    feedAnimation.current?.stop();
    feedAnimation.current = null;
    stopSound.current?.();
    stopSound.current = null;
  }

  const resetPaper = useEffectEvent(() => {
    const feed = feedRef.current;

    stopFeed();

    if (feed) {
      feed.style.opacity = "0";
      feed.style.transform = hiddenPaperTransform;
    }
  });

  const startFeed = useEffectEvent(() => {
    const feed = feedRef.current;
    const sway = swayRef.current;

    if (!feed || !sway) {
      return;
    }

    stopFeed();
    onFeedStart();

    const id = feedId.current;
    const finish = () => {
      if (id !== feedId.current) {
        return;
      }

      feedAnimation.current = null;
      stopSound.current = null;
      onFeedEnd();
    };

    if (!shouldMove) {
      feed.style.transform = visiblePaperTransform;
      feedAnimation.current = animateElement(
        feed,
        { opacity: 1 },
        { duration: animate ? 0.16 : 0, ease: easeOut },
      );
      feedAnimation.current.then(finish);
      return;
    }

    // offsetHeight ignores transforms, so this is the full receipt length.
    const plan = planFeed(feed.offsetHeight, feedMotion, feedSpeed);
    const audioContext = sound ? getAudioContext() : null;

    feed.style.opacity = "1";
    stopSound.current = audioContext
      ? scheduleReceiptPrinterSound(audioContext, plan.segments)
      : null;
    feedAnimation.current = animateElement(
      feed,
      { transform: plan.transforms },
      { duration: plan.duration, ease: plan.ease, times: plan.times },
    );
    feedAnimation.current.then(() => {
      if (id !== feedId.current) {
        return;
      }

      // Released by the rollers, the paper swings once and settles.
      animateElement(
        sway,
        {
          transform: [
            "rotate(0deg)",
            "rotate(0.6deg)",
            "rotate(-0.35deg)",
            "rotate(0.12deg)",
            "rotate(0deg)",
          ],
        },
        { duration: 0.9, ease: "easeOut" },
      );
      finish();
    });
  });

  useEffect(() => {
    if (stage === "printing") {
      startFeed();
    } else if (stage === "processing") {
      resetPaper();
    }
    // Moving to "complete" lets any feed in progress finish.
  }, [stage]);

  useEffect(
    () => () => {
      // Stop the motor and sound on unmount, but leave the paper where it is.
      feedId.current += 1;
      feedAnimation.current?.stop();
      stopSound.current?.();
    },
    [],
  );

  return (
    <div
      className={cn(
        "relative z-50 -mt-4 w-[calc(80%+3rem)] max-w-full overflow-hidden px-6 pb-10",
        className,
      )}
      {...props}
    >
      {isReceiptVisible ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 -top-1 z-20 h-2 bg-grayscale-12/75 blur-[6px] dark:bg-grayscale-1/75"
        />
      ) : null}

      <div
        aria-hidden={stage !== "complete"}
        className="relative isolate before:pointer-events-none before:absolute before:inset-x-3 before:top-3 before:bottom-4 before:z-0 before:rounded-sm before:shadow-[0_8px_24px_color-mix(in_oklab,var(--color-grayscale-12)_24%,transparent)] before:content-[''] after:pointer-events-none after:absolute after:right-[8%] after:bottom-0 after:left-[8%] after:z-0 after:h-3 after:translate-y-1.5 after:rounded-full after:bg-grayscale-12/10 after:blur-lg after:content-[''] dark:before:shadow-[0_8px_24px_color-mix(in_oklab,var(--color-grayscale-1)_20%,transparent)] dark:after:bg-grayscale-1/10"
        ref={feedRef}
        style={initialPaperStyle}
      >
        <div className="relative origin-top" ref={swayRef}>
          {children}
        </div>
      </div>
    </div>
  );
}

export const ReceiptPrinter = {
  Barcode: ReceiptPrinterBarcode,
  Header: ReceiptPrinterHeader,
  Machine: ReceiptPrinterMachine,
  Output: ReceiptPrinterOutput,
  Paper: ReceiptPrinterPaper,
  Root: ReceiptPrinterRoot,
  Screen: ReceiptPrinterScreen,
  Status: ReceiptPrinterStatus,
};
