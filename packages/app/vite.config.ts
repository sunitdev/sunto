import { defineConfig } from 'vite';
import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [
    react(),
    // React Compiler memoizes components and values, so a change re-renders
    // only what depends on it.
    babel({ presets: [reactCompilerPreset()] }),
    {
      name: 'development-csp',
      apply: 'serve',
      transformIndexHtml(html) {
        // React's development refresh preamble is inline. Production keeps script-src self.
        return html.replace(
          "script-src 'self'",
          "script-src 'self' 'unsafe-inline'",
        );
      },
    },
    {
      name: 'production-csp',
      apply: 'build',
      transformIndexHtml(html) {
        // The dev server's websocket is only allowed while developing.
        return html.replace(' ws://127.0.0.1:5173', '');
      },
    },
  ],
  base: './',
  server: { port: 5173, strictPort: true },
});
