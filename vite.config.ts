import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          if (fs.existsSync(distDir)) {
            for (const file of ['script.js', 'console.html', 'console.js', 'veloid-auth.js']) {
              const srcFile = path.resolve(__dirname, file);
              if (fs.existsSync(srcFile)) {
                fs.cpSync(srcFile, path.resolve(distDir, file), {force: true});
              }
            }
            const assetDir = path.resolve(__dirname, 'asset');
            if (fs.existsSync(assetDir)) {
              fs.cpSync(assetDir, path.resolve(distDir, 'asset'), {recursive: true, force: true});
            }
            const outputCss = path.resolve(__dirname, 'src/output.css');
            if (fs.existsSync(outputCss)) {
              fs.mkdirSync(path.resolve(distDir, 'src'), {recursive: true});
              fs.cpSync(outputCss, path.resolve(distDir, 'src/output.css'), {force: true});
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
