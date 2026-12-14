import { defineConfig, devices } from '@playwright/test';

const PHONE_TAG = /@phone/;

// E2E_PREVIEW=1 serves the production build instead of the Vite dev server.
// A cold page load drops from ~10s (hundreds of unbundled modules) to ~2s, which
// is what keeps the phone matrix (3 widths + dark) cheap enough for CI.
const usePreview = process.env.E2E_PREVIEW === '1';

function phoneProject(name: string, width: number, height: number, colorScheme: 'light' | 'dark' = 'light') {
  return {
    name,
    grep: PHONE_TAG,
    use: {
      ...devices['Desktop Chrome'],
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
      colorScheme,
    },
  };
}

// E2E config for the synthetic public demo (no backend required).
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:8080',
    trace: 'on-first-retry',
  },
  projects: [
    // Desktop: every spec except the phone matrix (tagged @phone).
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, grepInvert: PHONE_TAG },
    // Phone matrix: only specs tagged @phone run here, on the adversarial
    // `?fixture=stress` demo data (see e2e/phone/). 375 = iPhone SE, 390 = the
    // common iPhone, 430 = Pro Max. Dark runs once, on the narrowest width.
    phoneProject('phone-375', 375, 667),
    phoneProject('phone-390', 390, 844),
    phoneProject('phone-430', 430, 932),
    phoneProject('phone-375-dark', 375, 667, 'dark'),
  ],
  webServer: {
    command: usePreview ? 'npm run build && npm run preview -- --host :: --port 8080 --strictPort' : 'npm run dev',
    url: 'http://localhost:8080',
    reuseExistingServer: !process.env.CI,
    timeout: usePreview ? 300_000 : 120_000,
    env: {
      ...process.env,
      // Demo route is backend-free, but the client module still requires these at boot.
      VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || 'https://example.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY:
        process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e2e-placeholder',
      VITE_SUPABASE_PROJECT_ID: process.env.VITE_SUPABASE_PROJECT_ID || 'example',
    },
  },
});
