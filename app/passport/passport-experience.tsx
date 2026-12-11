"use client";

import {
  ArrowCounterClockwiseIcon,
  ArrowRightIcon,
  BezierCurveIcon,
  BracketsCurlyIcon,
  CheckIcon,
  type Icon,
  PaletteIcon,
  TextAaIcon,
  TimerIcon,
  XIcon,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/helpers/classname-helper";
import { QUESTIONS, type StampIcon } from "./_lib/questions";
import type { PassportScene } from "./_lib/scene";
import "./passport.css";

type Phase = "cover" | "question" | "stamp" | "done";

const STEP_ICONS: Record<StampIcon, Icon> = {
  braces: BracketsCurlyIcon,
  curve: BezierCurveIcon,
  glyph: TextAaIcon,
  swatches: PaletteIcon,
  timer: TimerIcon,
};

// Where the passport sits in each phase. Inside this frame, the anchor takes the passport's own
// shape at the largest size that fits, and the scene springs the book into the anchor.
const FRAME_CLASS: Record<Phase, string> = {
  cover: "absolute inset-x-8 top-[4%] bottom-[19%]",
  question: "absolute right-5 bottom-[22px] h-[90px] w-[64px]",
  stamp: "absolute inset-x-6 top-[76px] bottom-[104px]",
  done: "absolute inset-x-6 top-[88px] bottom-[104px]",
};

// Opened to look at, over everything. On wider screens the anchor goes landscape, so the scene
// frames both pages.
const VIEW_FRAME_CLASS = "fixed inset-x-5 top-[104px] bottom-[108px]";

const ANCHOR_CLASS = "aspect-[88/125] w-[min(100cqw,calc(100cqh*0.704))]";
const SPREAD_ANCHOR_CLASS =
  "md:aspect-[176/125] md:w-[min(100cqw,calc(100cqh*1.408))]";

const pad = (value: number) => String(value).padStart(2, "0");

const enter = {
  animate: { opacity: 1, y: 0 },
  initial: { opacity: 0, y: 10 },
  transition: { duration: 0.32, ease: [0.23, 1, 0.32, 1] as const },
};

function PrimaryButton({
  children,
  onClick,
  icon = "arrow",
}: {
  children: string;
  onClick: () => void;
  icon?: "arrow" | "again";
}) {
  return (
    <motion.button
      {...enter}
      className="inline-flex h-10 cursor-pointer items-center gap-2 bg-[#1c2640] px-5 font-mono text-[12px] text-white tracking-[0.08em] shadow-[0_10px_24px_-12px_rgb(28_38_64/0.7)] outline-none transition-transform duration-150 focus-visible:ring-2 focus-visible:ring-[#1c2640] focus-visible:ring-offset-2 focus-visible:ring-offset-[#efebe4] active:scale-[0.97]"
      onClick={onClick}
      type="button"
    >
      {children}
      {icon === "arrow" ? (
        <ArrowRightIcon size={13} />
      ) : (
        <ArrowCounterClockwiseIcon size={13} />
      )}
    </motion.button>
  );
}

function Stepper({
  current,
  phase,
  results,
}: {
  current: number;
  phase: Phase;
  results: Array<boolean | null>;
}) {
  const listRef = useRef<HTMLOListElement>(null);

  // Keep the current step in view when the row is wider than the screen.
  useEffect(() => {
    const item = listRef.current?.children[current] as HTMLElement | undefined;
    const list = listRef.current;
    if (!item || !list) return;
    list.scrollTo({
      behavior: "smooth",
      left: item.offsetLeft - list.clientWidth / 2 + item.clientWidth / 2,
    });
  }, [current]);

  return (
    <nav aria-label="Progress" className="border-[#d6d0c6] border-b">
      <ol
        className="flex overflow-x-auto px-4 pt-3 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        ref={listRef}
      >
        {QUESTIONS.map((question, index) => {
          const StepIcon = STEP_ICONS[question.stamp.icon];
          const result = results[index];
          const isCurrent = phase !== "done" && index === current;
          const color =
            result === true
              ? question.stamp.ink
              : isCurrent
                ? "#1f1d1a"
                : "#b5afa5";
          return (
            <li
              className={cn(
                "flex items-start",
                index > 0 ? "min-w-0 flex-1" : "shrink-0",
              )}
              key={question.id}
            >
              {index > 0 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "mx-1.5 mt-[10px] h-px min-w-2 flex-1 transition-colors duration-300",
                    index <= current || phase === "done"
                      ? "bg-[#1f1d1a]"
                      : "bg-[#cfc9bf]",
                  )}
                />
              ) : null}
              <div
                aria-current={isCurrent ? "step" : undefined}
                className="flex min-w-[42px] shrink-0 flex-col items-center gap-1.5 transition-colors duration-300"
                style={{ color }}
              >
                <StepIcon size={21} weight={isCurrent ? "regular" : "light"} />
                <span
                  className={cn(
                    "font-mono text-[11px] tracking-[0.04em]",
                    result === false && "line-through",
                  )}
                >
                  {question.label}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Checkbox({
  state,
  ink,
}: {
  state: "idle" | "right" | "wrong" | "answer";
  ink: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-[21px] shrink-0 place-items-center border transition-colors duration-200",
        state === "idle" &&
          "border-[#8f897f] group-hover:border-[#1f1d1a] group-disabled:group-hover:border-[#8f897f]",
        state === "wrong" && "border-[#c2412d] text-[#c2412d]",
        state === "answer" && "border-[#1f1d1a] text-[#1f1d1a]",
        state === "right" && "text-white",
      )}
      style={
        state === "right" ? { background: ink, borderColor: ink } : undefined
      }
    >
      {state === "right" || state === "answer" ? (
        <CheckIcon size={13} weight="bold" />
      ) : null}
      {state === "wrong" ? <XIcon size={13} weight="bold" /> : null}
    </span>
  );
}

export function PassportExperience() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const sceneRef = useRef<PassportScene | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [phase, setPhase] = useState<Phase>("cover");
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [landed, setLanded] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [results, setResults] = useState<Array<boolean | null>>(() =>
    QUESTIONS.map(() => null),
  );

  const question = QUESTIONS[index];
  const isLast = index === QUESTIONS.length - 1;
  const answeredWrong = picked !== null && picked !== question.answer;
  const stampCount = results.filter(Boolean).length;
  // You can pick the passport up on the cover and while answering, not mid-stamp.
  const canView = ready && (phase === "cover" || phase === "question");

  // The anchor changes element between phases, so hand each new one to the scene.
  const setAnchor = useCallback((element: HTMLElement | null) => {
    anchorRef.current = element;
    if (element) sceneRef.current?.setAnchor(element);
  }, []);

  // three.js only loads once the page is up, and only in the browser.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const controller = new AbortController();
    let scene: PassportScene | null = null;
    import("./_lib/scene")
      .then(({ createPassportScene }) =>
        createPassportScene(canvas, controller.signal),
      )
      .then((created) => {
        if (!created) return;
        if (controller.signal.aborted) {
          created.dispose();
          return;
        }
        scene = created;
        sceneRef.current = created;
        created.setAnchor(anchorRef.current);
        setReady(true);
      })
      .catch((error) => {
        console.error(error);
        setFailed(true);
      });
    return () => {
      controller.abort();
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  // A right answer flies the passport in, opens it, and stamps it.
  useEffect(() => {
    if (phase !== "stamp") return;
    let live = true;
    setLanded(false);
    const scene = sceneRef.current;
    if (!scene) {
      setLanded(true);
      return;
    }
    scene.awardStamp(index).then(() => {
      if (live) setLanded(true);
    });
    return () => {
      live = false;
    };
  }, [phase, index]);

  const start = useCallback(() => {
    setIndex(0);
    setPicked(null);
    setPhase("question");
  }, []);

  useEffect(() => {
    sceneRef.current?.setHover(hovered && canView && !viewing);
  }, [hovered, canView, viewing]);

  const openPassport = () => {
    setHovered(false);
    setViewing(true);
    sceneRef.current?.setOpen(true);
  };

  const closePassport = useCallback(() => {
    setHovered(false);
    setViewing(false);
    sceneRef.current?.setOpen(false);
  }, []);

  useEffect(() => {
    if (!viewing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePassport();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewing, closePassport]);

  const choose = (option: number) => {
    if (picked !== null) return;
    setPicked(option);
    const correct = option === question.answer;
    setResults((previous) =>
      previous.map((value, i) => (i === index ? correct : value)),
    );
    if (correct) {
      window.setTimeout(() => setPhase("stamp"), 650);
    } else {
      sceneRef.current?.shake();
    }
  };

  const next = () => {
    if (isLast) {
      sceneRef.current?.setOpen(true);
      setPhase("done");
      return;
    }
    sceneRef.current?.setOpen(false);
    setIndex((value) => value + 1);
    setPicked(null);
    setPhase("question");
  };

  const restart = () => {
    const scene = sceneRef.current;
    scene?.setOpen(false);
    // Let the cover close over the old stamps before they go.
    window.setTimeout(() => scene?.clearStamps(), 700);
    setResults(QUESTIONS.map(() => null));
    setIndex(0);
    setPicked(null);
    setPhase("cover");
  };

  return (
    <main
      className="fixed inset-0 overflow-hidden bg-[#efebe4] font-sans text-[#1f1d1a] selection:bg-[#1c2640] selection:text-white"
      data-passport
    >
      <canvas
        className={cn(
          "pointer-events-none absolute inset-0 z-10 h-full w-full transition-opacity duration-700",
          ready ? "opacity-100" : "opacity-0",
        )}
        ref={canvasRef}
      />

      <div className="relative mx-auto flex h-full w-full max-w-[520px] flex-col">
        <header className="flex items-center gap-3 px-5 pt-5 pb-3">
          <Link
            className="font-pirata text-[30px] leading-none outline-none focus-visible:underline"
            href="/"
          >
            dqnamo
          </Link>
          <span className="pt-1 font-mono text-[10px] text-[#9a948a] tracking-[0.12em]">
            [DESIGN ENGINEERING]
          </span>
          <span className="ml-auto pt-1 font-mono text-[10px] text-[#4a463f] tracking-[0.12em]">
            VOL. 01
          </span>
        </header>

        {phase !== "cover" ? (
          <motion.div {...enter}>
            <Stepper current={index} phase={phase} results={results} />
          </motion.div>
        ) : null}

        <div className="relative min-h-0 flex-1">
          {/* Container queries make the frame a layer of its own, so it's raised as a whole,
              above the question text, or that would catch taps on the corner passport. */}
          <div
            className={cn(
              "pointer-events-none z-20 flex items-center justify-center [container-type:size]",
              viewing ? VIEW_FRAME_CLASS : FRAME_CLASS[phase],
            )}
          >
            {canView ? (
              // The passport itself is the button: the scene draws it right behind this box.
              <button
                aria-label={
                  viewing ? "Close your passport" : "Open your passport"
                }
                className={cn(
                  "pointer-events-auto cursor-pointer rounded-[6%] outline-none focus-visible:ring-2 focus-visible:ring-[#1c2640] focus-visible:ring-offset-4 focus-visible:ring-offset-[#efebe4]",
                  ANCHOR_CLASS,
                  viewing && SPREAD_ANCHOR_CLASS,
                )}
                onClick={viewing ? closePassport : openPassport}
                onPointerEnter={(event) => {
                  if (event.pointerType === "mouse") setHovered(true);
                }}
                onPointerLeave={() => setHovered(false)}
                ref={setAnchor}
                type="button"
              />
            ) : (
              <div
                aria-hidden="true"
                className={ANCHOR_CLASS}
                ref={setAnchor}
              />
            )}
          </div>

          {phase === "cover" && !viewing ? (
            <button
              className="group absolute inset-x-0 bottom-[9%] z-20 mx-auto flex w-fit cursor-pointer items-center justify-center px-4 py-3 outline-none"
              onClick={start}
              type="button"
            >
              <motion.span
                animate={{ opacity: ready || failed ? 1 : 0 }}
                className="inline-flex items-center gap-2 font-mono text-[#4a463f] text-[12px] tracking-[0.12em] group-focus-visible:underline"
                initial={{ opacity: 0 }}
                transition={{ delay: 0.5, duration: 0.5 }}
              >
                <span className="[@media(hover:none)]:hidden">
                  Click to start
                </span>
                <span className="hidden [@media(hover:none)]:inline">
                  Tap to start
                </span>
                <ArrowRightIcon
                  className="transition-transform duration-200 group-hover:translate-x-0.5"
                  size={12}
                />
              </motion.span>
            </button>
          ) : null}

          {phase === "question" ? (
            <>
              <motion.div
                className="h-full overflow-y-auto px-5 pt-8 pb-32"
                key={question.id}
                {...enter}
              >
                <h1 className="text-pretty font-light text-[21px] leading-[1.38] tracking-[-0.01em]">
                  {question.prompt}
                </h1>
                <ul className="mt-9 space-y-[22px]">
                  {question.options.map((option, optionIndex) => {
                    const isPicked = picked === optionIndex;
                    const isAnswer = optionIndex === question.answer;
                    const state =
                      picked === null
                        ? "idle"
                        : isPicked
                          ? isAnswer
                            ? "right"
                            : "wrong"
                          : isAnswer && answeredWrong
                            ? "answer"
                            : "idle";
                    return (
                      <li key={option}>
                        <motion.button
                          animate={
                            state === "wrong"
                              ? { x: [0, -6, 6, -4, 4, 0] }
                              : { x: 0 }
                          }
                          className={cn(
                            "group flex w-full cursor-pointer items-center gap-4 text-left outline-none transition-opacity duration-300 disabled:cursor-default",
                            picked !== null && state === "idle" && "opacity-35",
                          )}
                          disabled={picked !== null}
                          onClick={() => choose(optionIndex)}
                          transition={{ duration: 0.4 }}
                          type="button"
                        >
                          <Checkbox ink={question.stamp.ink} state={state} />
                          <span
                            className={cn(
                              "font-mono text-[14px] uppercase tracking-[0.14em] group-focus-visible:underline",
                              state === "wrong" &&
                                "text-[#8f897f] line-through",
                            )}
                            style={
                              state === "right"
                                ? { color: question.stamp.ink }
                                : undefined
                            }
                          >
                            {option}
                          </span>
                        </motion.button>
                      </li>
                    );
                  })}
                </ul>

                {answeredWrong ? (
                  <motion.div {...enter} className="mt-9">
                    <p className="max-w-[34ch] text-[#6d675e] text-[13px] leading-5">
                      <span className="font-medium text-[#1f1d1a]">
                        No stamp this time.
                      </span>{" "}
                      {question.fact}
                    </p>
                    <div className="mt-6">
                      <PrimaryButton onClick={next}>
                        {isLast ? "See your passport" : "Next question"}
                      </PrimaryButton>
                    </div>
                  </motion.div>
                ) : null}
              </motion.div>

              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-[66px] items-center border-[#d6d0c6] border-t px-5">
                <span className="font-mono text-[#8d877d] text-[11px] tracking-[0.12em]">
                  {pad(index + 1)} / {pad(QUESTIONS.length)}
                </span>
              </div>
            </>
          ) : null}

          {phase === "stamp" ? (
            <>
              <motion.p
                {...enter}
                className="px-5 pt-5 text-[#6d675e] text-[13px] leading-5"
              >
                <span className="font-medium text-[#1f1d1a]">Correct.</span>{" "}
                {question.fact}
              </motion.p>
              <div className="absolute inset-x-0 bottom-9 z-20 flex justify-center">
                {landed ? (
                  <PrimaryButton onClick={next}>
                    {isLast ? "See your passport" : "Next stamp"}
                  </PrimaryButton>
                ) : null}
              </div>
            </>
          ) : null}

          {phase === "done" ? (
            <>
              <motion.div {...enter} className="px-5 pt-5">
                <h1 className="font-light text-[22px] leading-tight">
                  {stampCount === QUESTIONS.length
                    ? "A full passport."
                    : "Your passport"}
                </h1>
                <p className="mt-2 font-mono text-[#8d877d] text-[11px] uppercase tracking-[0.14em]">
                  {stampCount} of {QUESTIONS.length} stamps collected
                </p>
              </motion.div>
              <div className="absolute inset-x-0 bottom-9 z-20 flex justify-center">
                <PrimaryButton icon="again" onClick={restart}>
                  Start again
                </PrimaryButton>
              </div>
            </>
          ) : null}

          {failed ? (
            <p className="absolute inset-x-5 top-1/3 text-center text-[#6d675e] text-[13px]">
              This passport needs WebGL, which this browser didn't give us.
            </p>
          ) : null}
        </div>
      </div>

      {/* Looking at the passport: the quiz blurs away behind it, and any tap outside closes it. */}
      <AnimatePresence>
        {viewing ? (
          <motion.button
            animate={{ opacity: 1 }}
            aria-label="Close your passport"
            className="fixed inset-0 z-[5] cursor-default bg-[#efebe4]/75 backdrop-blur-md"
            exit={{ opacity: 0 }}
            initial={{ opacity: 0 }}
            key="backdrop"
            onClick={closePassport}
            tabIndex={-1}
            transition={{ duration: 0.3 }}
            type="button"
          />
        ) : null}
      </AnimatePresence>
      {viewing ? (
        <div className="pointer-events-none fixed inset-0 z-20 mx-auto flex max-w-[520px] flex-col justify-between px-5 pt-5 pb-9">
          <motion.div
            {...enter}
            className="pointer-events-auto flex items-start justify-between gap-4"
          >
            <div>
              <h2 className="font-light text-[22px] leading-tight">
                Your passport
              </h2>
              <p className="mt-2 font-mono text-[#8d877d] text-[11px] uppercase tracking-[0.14em]">
                {stampCount === 0
                  ? "No stamps yet"
                  : `${stampCount} of ${QUESTIONS.length} stamps`}
              </p>
            </div>
            <button
              aria-label="Close your passport"
              className="grid size-9 cursor-pointer place-items-center rounded-full border border-[#d6d0c6] bg-[#efebe4] text-[#4a463f] outline-none transition-[color,transform] duration-150 hover:text-[#1f1d1a] focus-visible:ring-2 focus-visible:ring-[#1c2640] active:scale-[0.95]"
              onClick={closePassport}
              type="button"
            >
              <XIcon size={15} />
            </button>
          </motion.div>
          <div className="pointer-events-auto flex justify-center">
            {phase === "cover" ? (
              <PrimaryButton
                onClick={() => {
                  closePassport();
                  start();
                }}
              >
                Start the quiz
              </PrimaryButton>
            ) : (
              <PrimaryButton onClick={closePassport}>
                Back to the question
              </PrimaryButton>
            )}
          </div>
        </div>
      ) : null}
    </main>
  );
}
