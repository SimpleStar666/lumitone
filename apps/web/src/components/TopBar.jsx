import { Download, FolderOpen, House, ShieldCheck, Upload } from 'lucide-react';
import { asset, isDesktopShell } from '../lib/platform.js';

export default function TopBar({ hasPhoto, canExport, onPickPhoto, onExport, onHome }) {
  const desktopShell = isDesktopShell();
  return (
    <header className={`topbar ${desktopShell ? 'topbar-electron' : ''}`}>
      <button
        type="button"
        className="brand brand-home"
        onClick={onHome}
        title={hasPhoto ? '返回首页' : 'LumiTone 拾光调色'}
        aria-label={hasPhoto ? 'LumiTone 拾光调色 · 返回首页' : 'LumiTone 拾光调色'}
        data-testid="brand-home"
      >
        <img className="brand-logo" src={asset('brand/icon-192.png')} alt="" draggable="false" />
        <span className="brand-words">
          <span className="brand-name">LumiTone</span>
          <span className="brand-cn">拾光调色</span>
        </span>
      </button>

      <div className="topbar-right">
        {!hasPhoto && (
          <span className="topbar-note">
            <ShieldCheck size={14} aria-hidden="true" />
            完全本地运行 · 无会员
          </span>
        )}
        {hasPhoto ? (
          <>
            <button
              type="button"
              className="btn btn-quiet btn-sm topbar-home"
              onClick={onHome}
              title="返回首页，换一张照片（Alt + ←）"
              data-testid="go-home"
            >
              <House size={16} aria-hidden="true" />
              <span>首页</span>
            </button>
            <button
              type="button"
              className="btn btn-quiet btn-sm topbar-open"
              onClick={onPickPhoto}
              title="打开另一张照片（Ctrl+O）"
              aria-label="打开照片"
              data-testid="open-photo"
            >
              <FolderOpen size={16} aria-hidden="true" />
              <span className="btn-label-open">打开照片</span>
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