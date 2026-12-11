// The passport's questions. Each one earns its own stamp, so each carries the stamp's design
// too: its shape, its ink, and the few words printed on it.

export type StampShape = "rect" | "round" | "hex" | "oval" | "ticket";

export type StampIcon = "curve" | "timer" | "swatches" | "glyph" | "braces";

export type Question = {
  id: string;
  /** The step's name in the progress row. */
  label: string;
  prompt: string;
  options: string[];
  /** The index of the right option. */
  answer: number;
  /** Shown once they've answered, right or wrong. */
  fact: string;
  stamp: {
    shape: StampShape;
    icon: StampIcon;
    ink: string;
    /** The big word on the stamp. */
    title: string;
    /** A smaller line under it. */
    caption: string;
  };
};

export const QUESTIONS: Question[] = [
  {
    id: "motion",
    label: "Motion",
    prompt:
      "Animate only two properties and the browser can skip layout and paint entirely. Which two?",
    options: ["Width + height", "Transform + opacity", "Top + left"],
    answer: 1,
    fact: "Transform and opacity can run on the compositor, so they stay smooth even when the main thread is busy.",
    stamp: {
      shape: "rect",
      icon: "curve",
      ink: "#d4432f",
      title: "MOTION",
      caption: "COMPOSITED",
    },
  },
  {
    id: "frames",
    label: "Frames",
    prompt:
      "On a 120Hz screen, how long does the browser get to draw each frame?",
    options: ["16.7 ms", "8.3 ms", "4.2 ms"],
    answer: 1,
    fact: "1000 ms ÷ 120 frames ≈ 8.3 ms. At 60Hz you get twice that: 16.7 ms.",
    stamp: {
      shape: "round",
      icon: "timer",
      ink: "#27407a",
      title: "8.3MS",
      caption: "120 FRAMES A SECOND",
    },
  },
  {
    id: "colour",
    label: "Colour",
    prompt:
      "Radix Colors splits every hue into a scale, from app background to high-contrast text. How many steps?",
    options: ["9 steps", "10 steps", "12 steps"],
    answer: 2,
    fact: "Twelve: 1–2 for backgrounds, 3–5 for components, 6–8 for borders, 9–10 for solids, 11–12 for text.",
    stamp: {
      shape: "hex",
      icon: "swatches",
      ink: "#2b7a55",
      title: "COLOUR",
      caption: "12 STEPS",
    },
  },
  {
    id: "type",
    label: "Type",
    prompt:
      "Since 1916, the London Underground has signed its stations in one typeface. Which one?",
    options: ["Helvetica", "Johnston", "Gill Sans"],
    answer: 1,
    fact: "Edward Johnston drew it for the Underground. Gill Sans came later, from his student Eric Gill.",
    stamp: {
      shape: "oval",
      icon: "glyph",
      ink: "#6a3d9a",
      title: "JOHNSTON",
      caption: "LONDON · 1916",
    },
  },
  {
    id: "css",
    label: "History",
    prompt:
      "Håkon Wium Lie first proposed Cascading Style Sheets in which year?",
    options: ["1991", "1994", "1998"],
    answer: 1,
    fact: "October 1994, at CERN. CSS1 became a W3C recommendation two years later.",
    stamp: {
      shape: "ticket",
      icon: "braces",
      ink: "#b5651d",
      title: "CSS",
      caption: "EST. 1994",
    },
  },
];
