#!/usr/bin/env node
/**
 * Copies third-party browser assets that are too big to bundle into
 * public/vendor/ (git-ignored). Runs before `dev` and `build`.
 *
 *   opencv.js — loaded on demand by the "Try it in your space" studio for
 *               surface detection and perspective maths.
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname } from "node:path";

const assets = [{ from: "node_modules/@techstark/opencv-js/dist/opencv.js", to: "public/vendor/opencv.js" }];

for (const { from, to } of assets) {
  if (!existsSync(from)) {
    console.warn(`[copy-vendor] ${from} not found — run \`npm install\`. The preview studio will fall back to its built-in detector.`);
    continue;
  }
  if (existsSync(to) && statSync(to).size === statSync(from).size) continue;
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  console.log(`[copy-vendor] ${to} (${(statSync(to).size / 1024 / 1024).toFixed(1)} MB)`);
}
