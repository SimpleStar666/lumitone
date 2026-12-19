import { Download, FolderOpen, ShieldCheck, Upload } from 'lucide-react';
import { asset, isDesktopShell } from '../lib/platform.js';

export default function TopBar({ hasPhoto, canExport, onPickPhoto, onExport }) {
  const desktopShell = isDesktopShell();
  return (
    <header className={`topbar ${desktopShell ? 'topbar-electron' : ''}`}>
      <div className="brand" aria-label="LumiTone 拾光调色">
        <img className="brand-logo" src={asset('brand/icon-192.png')} alt="" draggable="false" />
        <div className="brand-words">
          <span className="brand-name">LumiTone</span>
          <span className="brand-cn">拾光调色</span>
        </div>
      </div>

      <div className="topbar-right">
        {!hasPhoto && (
          <span className="topbar-note">
            <ShieldCheck size={14} aria-hidden="true" />
            完全本地运行 · 无会员
          </span>
        )}
        {hasPhoto ? (
          <>
            <button type="button" className="btn btn-quiet btn-sm" onClick={onPickPhoto} title="打开另一张照片（Ctrl+O）">
              <FolderOpen size={16} aria-hidden="true" />
              <span>打开照片</span>
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onExport}
              disabled={!canExport}
              title="导出照片（Ctrl+S）"
              data-testid="open-export"
            >
              <Download size={16} aria-hidden="true" />
              <span>导出</span>
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-quiet btn-sm" onClick={onPickPhoto}>
            <Upload size={16} aria-hidden="true" />
            <span>选择照片</span>
          </button>
        )}
      </div>
    </header>
  );
}