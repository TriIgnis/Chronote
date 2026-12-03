import type { ThemeId } from "../core/types";

export const DEFAULT_THEME: ThemeId = "paper";

export const THEME_LABELS: Readonly<Record<ThemeId, string>> = {
 paper: "Paper · 暖纸",
 midnight: "Midnight · 暖夜",
 system: "跟随 Obsidian",
};

export const DESIGN_TOKENS: Partial<Record<ThemeId, Readonly<Record<string, string>>>> = {
 paper: {
  "--chronote-paper": "#FFFCF8",
  "--chronote-surface": "#FFF9F3",
  "--chronote-ink": "#39332F",
  "--chronote-muted": "#756960",
  "--chronote-line": "#EEE7DF",
  "--chronote-accent": "#A85C3C",
  "--chronote-button": "#A85C3C",
  "--chronote-button-hover": "#823820",
  "--chronote-tint": "#F7E8D9",
  "--chronote-success": "#247A4B",
  "--chronote-warning": "#845300",
  "--chronote-error": "#B42318",
  "--atomic-editor-fg-faint": "#8A7E75",
  "--atomic-editor-accent-bright": "#C87955",
  "--atomic-editor-accent-soft": "#E9C4A6",
  "--atomic-editor-code-rail": "#C87955",
 },
 midnight: {
  "--chronote-paper": "#211C19",
  "--chronote-surface": "#2A2420",
  "--chronote-ink": "#F8EEE7",
  "--chronote-muted": "#C7B9AE",
  "--chronote-line": "#51433A",
  "--chronote-accent": "#F0B18D",
  "--chronote-button": "#A85C3C",
  "--chronote-button-hover": "#C87955",
  "--chronote-tint": "#463028",
  "--chronote-success": "#78D394",
  "--chronote-warning": "#E8BA63",
  "--chronote-error": "#FF9D92",
  "--atomic-editor-fg-faint": "#AA9A8F",
  "--atomic-editor-accent-bright": "#E3A17F",
  "--atomic-editor-accent-soft": "#B97452",
  "--atomic-editor-code-bg": "#342A25",
  "--atomic-editor-code-rail": "#B97452",
  "--atomic-editor-link-hover": "#FFD1B8",
 },
};
