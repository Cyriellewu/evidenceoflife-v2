import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      // Type scale in px so sizes ignore the 18px root font-size (text-xs/sm/base
      // stay rem-based and untouched). Weight is set only where the role implies
      // one, so `font-*` classes can still override it. No negative tracking: the
      // picker page sets none, and it crowds Chinese and LXGW WenKai.
      fontSize: {
        caption2: ['13px', { lineHeight: '18px', letterSpacing: '0.01em' }],
        caption: ['13px', { lineHeight: '18px' }],
        footnote: ['14px', { lineHeight: '20px', letterSpacing: '0' }],
        subhead: ['15px', { lineHeight: '22px', letterSpacing: '0' }],
        body: ['16px', { lineHeight: '24px', letterSpacing: '0' }],
        // Apple's callout: body size with a tighter line, for handwritten list rows and inputs.
        callout: ['16px', { lineHeight: '22px', letterSpacing: '0' }],
        headline: ['17px', { lineHeight: '22px', letterSpacing: '0', fontWeight: '600' }],
        title3: ['20px', { lineHeight: '26px', letterSpacing: '0', fontWeight: '600' }],
        title2: ['22px', { lineHeight: '28px', letterSpacing: '0', fontWeight: '700' }],
        title1: ['28px', { lineHeight: '34px', letterSpacing: '0', fontWeight: '700' }],
        display: ['34px', { lineHeight: '40px', letterSpacing: '0', fontWeight: '700' }],
      },
      fontFamily: {
        sans: ['"Source Serif 4"', '"LXGW WenKai TC"', 'Kaiti SC', 'Songti SC', 'Noto Serif SC', 'Georgia', 'serif'],
        serif: ['"Source Serif 4"', '"LXGW WenKai TC"', 'Kaiti SC', 'Songti SC', 'Noto Serif SC', 'Georgia', 'serif'],
        // Photo captions only (the polaroid hand): Caveat for Latin, the app's WenKai for Chinese.
        caption: ['Caveat', '"LXGW WenKai TC"', 'cursive'],
        handwriting: ['"LXGW WenKai TC"', '"Source Serif 4"', 'Songti SC', 'Noto Serif SC', 'cursive'],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        "2xl": "1.25rem",
        "3xl": "1.5rem",
      },
      boxShadow: {
        soft: "var(--shadow-soft)",
        elevated: "var(--shadow-elevated)",
      },
      // Motion tokens (src/styles/tokens.css). tailwindcss-animate reuses these
      // for animate-in/out, so `duration-medium ease-standard` times both.
      transitionTimingFunction: {
        standard: "var(--ease-standard)",
        exit: "var(--ease-exit)",
        press: "var(--ease-press)",
      },
      transitionDuration: {
        press: "var(--dur-press)",
        micro: "var(--dur-micro)",
        small: "var(--dur-small)",
        medium: "var(--dur-medium)",
        sheet: "var(--dur-sheet)",
        "sheet-close": "var(--dur-sheet-close)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(20px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "today-rule-breathe": {
          "0%, 100%": { width: "10px", opacity: "0.45" },
          "50%":      { width: "20px", opacity: "0.85" },
        },
        "today-label-breathe": {
          "0%, 100%": { letterSpacing: "0.16em", opacity: "0.75" },
          "50%":      { letterSpacing: "0.20em", opacity: "1" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.3s ease-out",
        "slide-up": "slide-up 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
        "today-rule-breathe":  "today-rule-breathe 4s ease-in-out infinite",
        "today-label-breathe": "today-label-breathe 4s ease-in-out infinite",
      },
    },
  },
  plugins: [tailwindcssAnimate],
} satisfies Config;
