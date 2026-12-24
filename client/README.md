# Family screen client

This workspace contains the touchscreen UI. Start with the [project README](../README.md) for data sources, configuration and development commands. The [Pi installation guide](../docs/pi-install.md) covers the full-screen kiosk.

Navigation and board selection live in `src/App.tsx`. Screens live in `src/features/`. The shared header and sidebar live in `src/components/`. Theme variables live in `src/index.css`, and `TailwindSafelist.tsx` contains literal classes for colors returned by the backend.

From the repository root, run `npm run lint -w client` for linting or `npm run build -w client` for TypeScript and Vite checks.
