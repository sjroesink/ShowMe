import type { ThemeRegistration } from "shiki";

/**
 * Lightweight, low-chroma Shiki theme. Every colour maps to a `--code-*` CSS
 * variable in index.css so light and dark mode share one highlight pass with
 * understated, easy-to-scan syntax tints instead of heavy neon colours.
 */
export const showMeCodeTheme: ThemeRegistration = {
  name: "showme-subtle",
  type: "dark",
  colors: {
    "editor.foreground": "var(--code-plain)",
    "editor.background": "var(--sm-code)",
  },
  tokenColors: [
    {
      scope: ["comment", "punctuation.definition.comment", "string.quoted.docstring"],
      settings: { foreground: "var(--code-comment)", fontStyle: "italic" },
    },
    {
      scope: [
        "keyword",
        "storage",
        "storage.type",
        "storage.modifier",
        "keyword.control",
        "variable.language",
        "entity.name.tag",
      ],
      settings: { foreground: "var(--code-keyword)", fontStyle: "" },
    },
    {
      scope: ["punctuation", "meta.brace", "keyword.operator"],
      settings: { foreground: "var(--code-punct)", fontStyle: "" },
    },
    {
      scope: [
        "entity.name.function",
        "entity.name.function.member",
        "support.function",
        "meta.function-call",
        "meta.function-call.generic",
      ],
      settings: { foreground: "var(--code-function)", fontStyle: "" },
    },
    {
      scope: [
        "entity.name.type",
        "entity.name.type.class",
        "entity.name.type.interface",
        "entity.name.type.struct",
        "entity.name.type.parameter",
        "entity.name.class",
        "entity.other.inherited-class",
        "support.type",
        "support.type.property-name",
        "support.class",
        "storage.type.primitive",
        "entity.other.attribute-name",
      ],
      settings: { foreground: "var(--code-type)", fontStyle: "" },
    },
    {
      scope: [
        "string",
        "string.template",
        "string.regexp",
        "punctuation.definition.string",
        "markup.inline.raw",
      ],
      settings: { foreground: "var(--code-string)", fontStyle: "" },
    },
    {
      scope: ["constant.numeric", "constant.language", "constant.character", "support.constant"],
      settings: { foreground: "var(--code-number)", fontStyle: "" },
    },
  ],
};
