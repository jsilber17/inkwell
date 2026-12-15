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
        primary: v("primary"),
        "primary-ink": v("primary-ink"),
        read: v("read"),
        good: v("good"),
        bad: v("bad"),
        ins: v("ins"),
        del: v("del"),
      },
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", "\"SF Pro Text\"", "system-ui", "\"Segoe UI\"", "sans-serif"],
        display: ["ui-serif", "\"New York\"", "\"Iowan Old Style\"", "Charter", "Georgia", "serif"],
        serif: ["ui-serif", "\"New York\"", "\"Iowan Old Style\"", "Charter", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
} satisfies Config;
