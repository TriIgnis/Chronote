import type { ThemeId } from "../core/types";
import { DEFAULT_THEME, DESIGN_TOKENS, THEME_LABELS } from "./DesignTokens";

function isTheme(value: unknown): value is ThemeId {
 return typeof value === "string" && Object.prototype.hasOwnProperty.call(THEME_LABELS, value);
}

export const ThemeManager = {
 isTheme,
 apply(root: HTMLElement, theme: unknown): void {
  const selectedTheme = isTheme(theme) ? theme : DEFAULT_THEME;
  root.dataset.theme = selectedTheme;
  const tokenNames = new Set<string>();
  for (const tokens of [DESIGN_TOKENS.paper, DESIGN_TOKENS.midnight]) {
   for (const tokenName of Object.keys(tokens ?? {})) tokenNames.add(tokenName);
  }
  for (const tokenName of tokenNames) root.style.removeProperty(tokenName);
  for (const [tokenName, value] of Object.entries(DESIGN_TOKENS[selectedTheme] ?? {})) {
   root.style.setProperty(tokenName, value);
  }
 },
};
