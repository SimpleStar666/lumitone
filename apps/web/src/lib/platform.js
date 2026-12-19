/** 资源路径：统一走 Vite 的 base，兼容 app://、Android 虚拟域名与子路径部署 */
export function asset(relPath) {
  const base = import.meta.env.BASE_URL || './';
  return `${base}${String(relPath).replace(/^\/+/, '')}`;
}

export function isDesktopShell() {
  return typeof window !== 'undefined' && Boolean(window.lumitone && window.lumitone.isDesktop);
}

export function isAndroidShell() {
  if (typeof window === 'undefined') return false;
  if (window.LumiToneAndroid) return true;
  return /LumiToneAndroid/i.test(navigator.userAgent || '');
}

/** 保存导出的图片：Windows 原生保存对话框 / Android 相册 / 浏览器下载 */
export async function saveExportFile({ dataUrl, filename, mime }) {
  if (typeof window !== 'undefined' && window.lumitone && typeof window.lumitone.saveImage === 'function') {
    const res = await window.lumitone.saveImage({ dataUrl, defaultName: filename });
    if (res && res.canceled) return { canceled: true };
    if (!res || !res.saved) throw new Error((res && res.error) || '保存文件失败');
    return { canceled: false, kind: 'desktop', path: res.path || filename };
  }

  if (typeof window !== 'undefined' && window.LumiToneAndroid && typeof window.LumiToneAndroid.saveImage === 'function') {
    const raw = window.LumiToneAndroid.saveImage(dataUrl, filename, mime);
    let res;
    try {
      res = JSON.parse(raw);
    } catch (err) {
      res = { ok: raw === 'OK' || raw === 'true' };
    }
    if (!res || !res.ok) throw new Error((res && res.error) || '保存到相册失败');
    return { canceled: false, kind: 'android', location: res.location || filename };
  }

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  return { canceled: false, kind: 'web', location: filename };
}