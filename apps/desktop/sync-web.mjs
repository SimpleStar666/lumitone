// 将 apps/web/dist 同步到 apps/desktop/dist-web，供 electron-builder 打包进 asar
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '..', 'web', 'dist');
const dst = path.join(here, 'dist-web');

if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error('[sync-web] 未找到 apps/web/dist/index.html，请先运行 npm run build');
  process.exit(1);
}

fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log(`[sync-web] 已同步 ${fs.readdirSync(dst).length} 项到 apps/desktop/dist-web`);