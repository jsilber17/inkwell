import type { Config } from "tailwindcss";

const v = (name: string) => `var(--${name})`;

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        page: v("page"),
        surface: v("surface-1"),
        surface2: v("surface-2"),
        ink: v("text-primary"),
        ink2: v("text-secondary"),
        muted: v("text-muted"),
        hairline: v("gridline"),
        accent: v("accent"),
        "accent-ink": v("accent-ink"),
        read: v("read"),
        good: v("good"),
        bad: v("bad"),
        ins: v("ins"),
        del: v("del"),
      },
      fontFamily: {
        sans: ["system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        serif: ["\"Iowan Old Style\"", "\"Palatino Linotype\"", "Palatino", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
} satisfies Config;
