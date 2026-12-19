import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

// 仅在生产构建注入严格 CSP（开发模式 Vite HMR 需要内联脚本与 WebSocket）
function lumitoneCsp() {
  return {
    name: 'lumitone-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const meta = `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`;
      return html.replace('<head>', `<head>\n    ${meta}`);
    },
  };
}

// 使用相对 base，使同一份构建产物可以同时运行在：
// - Electron 自定义协议 app://lumitone/
// - Android WebView 本地虚拟域名 https://appassets.androidplatform.net/
// - 任意静态站点子路径
export default defineConfig({
  base: './',
  plugins: [react(), lumitoneCsp()],
  server: {
    port: 5173,
    strictPort: true,
  },
  worker: {
    format: 'iife',
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
  },
});