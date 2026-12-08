import { scoreColor, scoreInk, scoreTint } from "@/lib/score";

export const scale = (rubric) => Array.from({ length: rubric.max - rubric.min + 1 }, (_, i) => rubric.min + i);

const level = (rubric, value) => 1 + ((value - rubric.min) * 4) / (rubric.max - rubric.min);

export const ratingColor = (rubric, value) => scoreColor(level(rubric, value));
export const ratingInk = (rubric, value) => scoreInk(level(rubric, value));
export const ratingTint = (rubric, value) => scoreTint(level(rubric, value));
