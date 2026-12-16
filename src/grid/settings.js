// A workbook's settings: one JSON object in a `<script type="application/json" sheet-settings="">`
// after the last tab, left out while every setting has its default. `locale` is the region the
// sheet is read and typed in (`locales.js`); absent means United States, so a file saved before
// the setting existed keeps its bytes.

import { EN_US } from "./locales.js";

// The launch regions, as the tags the file stores.
export const REGIONS = [EN_US.tag, "en-GB", "en-IE", "en-CA", "en-AU", "en-NZ", "de", "fr", "es", "it", "nl", "pt-BR"];
export const SETTINGS_KEYS = ["locale"];
const DEFAULTS = { locale: EN_US.tag };
const VALID = { locale: (value) => REGIONS.includes(value) };

const plainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// The browser languages a launch region answers for: its own tag, and for the regions named by a
// language alone, that language and its home country ("de", "de-DE"). A language spoken with other
// marks elsewhere ("de-CH", "es-MX", "pt-PT") names no region.
const LANGUAGES = new Map(REGIONS.flatMap((tag) => (tag.includes("-") ? [[tag.toLowerCase(), tag]] : [[tag, tag], [`${tag}-${tag}`, tag]])));
LANGUAGES.set("en", EN_US.tag);

// The launch region a browser language names ("de-DE" is "de"), or null: a new file's creator's
// region.
export function regionFor(language) {
  return typeof language === "string" ? LANGUAGES.get(language.toLowerCase()) ?? null : null;
}

// The settings as stored: known keys with valid values other than their default, in key order.
export function cleanSettings(settings) {
  const out = {};
  if (!plainObject(settings)) return out;
  for (const key of SETTINGS_KEYS) {
    const value = settings[key];
    if (VALID[key](value) && value !== DEFAULTS[key]) out[key] = value;
  }
  return out;
}

// The block's text, or null when every setting has its default and the block is left out.
export function settingsJson(settings) {
  const clean = cleanSettings(settings);
  return Object.keys(clean).length === 0 ? null : JSON.stringify(clean);
}

// The settings a block's text holds; text that is not a JSON object reads as the defaults.
export function parseSettings(text) {
  try {
    return cleanSettings(JSON.parse(text));
  } catch {
    return {};
  }
}

// What is wrong with a settings action, or null. `set` names each setting it changes, null for its
// default.
export function settingsProblem(action) {
  if (action.v !== 1 || !plainObject(action.set)) return "a settings action is { v: 1, t: \"settings\", set }";
  const keys = Object.keys(action.set);
  if (keys.length === 0) return "a settings action changes a setting";
  for (const key of keys) {
    if (!SETTINGS_KEYS.includes(key)) return `${key} is not a setting`;
    if (action.set[key] !== null && !VALID[key](action.set[key])) return `${key} is one of ${REGIONS.join(", ")}, or null`;
  }
  return null;
}
