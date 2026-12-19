import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Images, ImagePlus, Palette, SlidersHorizontal } from 'lucide-react';
import { getPreset, isManualNeutral, listPresets, zeroManual } from '@lumitone/core';
import { EngineClient } from './lib/engineClient.js';
import {
  EXPORT_MAX_SIDE,
  blobToDataUrl,
  loadPreviewPixels,
  makeExportPixels,
  pixelsToBlob,
  pixelsToDataUrl,
  sanitizeFilename,
  scalePixels,
} from './lib/image.js';
import { buildThumbnailMap } from './lib/thumbs.js';
import { asset, saveExportFile } from './lib/platform.js';
import { REF_EXAMPLES, SAMPLES } from './samples.js';
import { useMediaQuery } from './hooks/useMediaQuery.js';
import TopBar from './components/TopBar.jsx';
import Landing from './components/Landing.jsx';
import PhotoStage from './components/PhotoStage.jsx';
import StylePanel, { CategoryBar, StyleDescription, StyleGrid, StyleStrengthBlock } from './components/StylePanel.jsx';
import AdjustPanel from './components/AdjustPanel.jsx';
import ReferencePanel from './components/ReferencePanel.jsx';
import ExportModal from './components/ExportModal.jsx';
import Toast from './components/Toast.jsx';
import { Spinner } from './components/controls.jsx';

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 24));
const yieldToPaint = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
const defaultLook = (refStrength = 75) => ({
  mode: 'style',
  presetId: 'auto',
  styleStrength: getPreset('auto').defaultStrength,
  refStrength,
});

function isImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|bmp|gif|avif|heic|heif)$/i.test(file.name || '');
}

function buildRecipe(look, manual, analysis, reference, photoId) {
  if (look.mode === 'reference' && reference) {
    return {
      manual,
      reference: {
        key: `${photoId}|${reference.id}`,
        targetProfile: analysis.profile,
        refProfile: reference.profile,
        strength: look.refStrength / 100,
      },
    };
  }
  const preset = getPreset(look.presetId);
  const base = preset.special === 'auto' ? analysis.auto : preset.params;
  return { base, strength: look.styleStrength / 100, manual };
}

export default function App() {
  const isMobile = useMediaQuery('(max-width: 980px)');
  const [photo, setPhoto] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [thumbnails, setThumbnails] = useState({});
  const [look, setLook] = useState(() => defaultLook());
  const [manual, setManual] = useState(() => zeroManual());
  const [reference, setReference] = useState(null);
  const [category, setCategory] = useState('featured');
  const [compare, setCompare] = useState(false);
  const [comparePos, setComparePos] = useState(50);
  const [result, setResult] = useState(null);
  const [isGrading, setIsGrading] = useState(false);
  const [loading, setLoading] = useState(null);
  const [loadingSampleId, setLoadingSampleId] = useState(null);
  const [refLoading, setRefLoading] = useState(false);
  const [inspectorTab, setInspectorTab] = useState('adjust');
  const [mobileTab, setMobileTab] = useState('styles');
  const [exportOpen, setExportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStep, setExportStep] = useState('');
  const [exportFormat, setExportFormat] = useState('jpg');
  const [exportQuality, setExportQuality] = useState(92);
  const [toast, setToast] = useState(null);
  const [dragOver, setDragOver] = useState(false);

  const engineRef = useRef(null);
  const photoInputRef = useRef(null);
  const refInputRef = useRef(null);
  const loadSeqRef = useRef(0);
  const refSeqRef = useRef(0);
  const gradeReqRef = useRef(0);
  const toastSeqRef = useRef(0);
  const photoIdSeq = useRef(0);
  const refIdSeq = useRef(0);
  const dragDepthRef = useRef(0);
  const exportBusyRef = useRef(false);

  // 供异步流程读取的最新状态镜像
  const photoRef = useRef(null);
  const lookRef = useRef(look);
  const referenceRef = useRef(reference);
  const analysisRef = useRef(analysis);
  const manualRef = useRef(manual);
  useEffect(() => { photoRef.current = photo; }, [photo]);
  useEffect(() => { lookRef.current = look; }, [look]);
  useEffect(() => { referenceRef.current = reference; }, [reference]);
  useEffect(() => { analysisRef.current = analysis; }, [analysis]);
  useEffect(() => { manualRef.current = manual; }, [manual]);
  useEffect(() => { exportBusyRef.current = exportBusy; }, [exportBusy]);

  const showToast = useCallback((message, type = 'success') => {
    if (!message) return;
    setToast({ id: ++toastSeqRef.current, message, type });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    const engine = new EngineClient();
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // ————————————————— 打开照片 / 载入样张 —————————————————
  const openPhotoBlob = useCallback(async (blob, meta = {}) => {
    const seq = ++loadSeqRef.current;
    setLoading('正在读取照片…');
    try {
      const info = await loadPreviewPixels(blob, 1600);
      if (seq !== loadSeqRef.current) return;

      setLoading('正在分析曝光与色彩…');
      const engine = engineRef.current;
      if (!engine) throw new Error('调色引擎尚未就绪，请稍后重试');
      const analyzed = await engine.analyze(info.pixels, info.width, info.height, true);
      if (seq !== loadSeqRef.current) return;

      setLoading('正在生成风格预览…');
      await yieldToPaint();
      const thumbs = buildThumbnailMap(info.pixels, info.width, info.height, analyzed.auto, 220);
      if (seq !== loadSeqRef.current) return;

      const prevLook = lookRef.current;
      const prevRef = referenceRef.current;
      let nextLook;
      if (meta.presetId) {
        const p = getPreset(meta.presetId);
        nextLook = { mode: 'style', presetId: p.id, styleStrength: p.special === 'original' ? 100 : p.defaultStrength, refStrength: prevLook.refStrength };
      } else if (prevRef && prevLook.mode === 'reference') {
        nextLook = { ...prevLook, mode: 'reference' };
      } else {
        nextLook = { mode: 'style', presetId: 'auto', styleStrength: getPreset('auto').defaultStrength, refStrength: prevLook.refStrength };
      }

      const id = `p${++photoIdSeq.current}`;
      const newPhoto = {
        id,
        name: meta.name || blob.name || 'photo.jpg',
        blob,
        previewPixels: info.pixels,
        previewW: info.width,
        previewH: info.height,
        origW: info.origW,
        origH: info.origH,
        size: blob.size || 0,
        source: meta.source || 'upload',
        sampleId: meta.sampleId || null,
      };
      const nextAnalysis = { profile: analyzed.profile, auto: analyzed.auto, desc: analyzed.desc };
      const cleanManual = zeroManual();

      lookRef.current = nextLook;
      manualRef.current = cleanManual;
      analysisRef.current = nextAnalysis;
      photoRef.current = newPhoto;
      gradeReqRef.current++;

      setPhoto(newPhoto);
      setAnalysis(nextAnalysis);
      setThumbnails(thumbs);
      setResult(null);
      setCompare(false);
      setComparePos(50);
      setLook(nextLook);
      setManual(cleanManual);
      setIsGrading(true);
      setLoading(null);
    } catch (err) {
      if (seq === loadSeqRef.current) {
        setLoading(null);
        showToast(err && err.message ? err.message : '读取照片失败，请换一张试试', 'error');
      }
    }
  }, [showToast]);

  const handlePhotoFile = useCallback((file) => {
    if (!file) return;
    if (!isImageFile(file)) {
      showToast('请选择图片文件（支持 JPG / PNG / WebP 等常见格式）', 'error');
      return;
    }
    openPhotoBlob(file, { name: file.name || 'photo.jpg', source: 'upload' });
  }, [openPhotoBlob, showToast]);

  const onPhotoInputChange = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) handlePhotoFile(file);
  };

  const handlePickPhoto = useCallback(() => {
    if (photoInputRef.current) photoInputRef.current.click();
  }, []);

  const handlePickSample = async (sample) => {
    if (loading) return;
    setLoadingSampleId(sample.id);
    setLoading('正在准备示例照片…');
    try {
      const res = await fetch(asset(sample.src));
      if (!res.ok) throw new Error('示例照片加载失败');
      const blob = await res.blob();
      await openPhotoBlob(blob, {
        name: sample.file,
        source: 'sample',
        sampleId: sample.id,
        presetId: sample.presetId,
      });
    } catch (err) {
      setLoading(null);
      showToast(err && err.message ? err.message : '示例照片加载失败', 'error');
    } finally {
      setLoadingSampleId(null);
    }
  };

  // ————————————————— 调色计算（预览） —————————————————
  useEffect(() => {
    if (!photo || !analysis) return undefined;
    const engine = engineRef.current;
    if (!engine) return undefined;
    const reqId = ++gradeReqRef.current;
    const photoId = photo.id;
    const recipe = buildRecipe(look, manual, analysis, reference, photoId);
    setIsGrading(true);

    const timer = setTimeout(async () => {
      try {
        const res = await engine.grade(photo.previewPixels, photo.previewW, photo.previewH, recipe);
        if (reqId !== gradeReqRef.current) return;
        setResult({ pixels: new Uint8ClampedArray(res.buffer), width: res.width, height: res.height, photoId });
        setIsGrading(false);
      } catch (err) {
        if (reqId !== gradeReqRef.current) return;
        setIsGrading(false);
        showToast(`调色计算失败：${err && err.message ? err.message : '未知错误'}`, 'error');
      }
    }, 28);

    return () => clearTimeout(timer);
  }, [photo, analysis, look, manual, reference, showToast]);

  // ————————————————— 风格与强度 —————————————————
  const selectPreset = useCallback((id) => {
    const preset = getPreset(id);
    const next = {
      ...lookRef.current,
      mode: 'style',
      presetId: preset.id,
      styleStrength: preset.special === 'original' ? 100 : preset.defaultStrength,
    };
    const clean = zeroManual();
    lookRef.current = next;
    manualRef.current = clean;
    setLook(next);
    setManual(clean);
  }, []);

  const useStyleMode = useCallback(() => {
    const prev = lookRef.current;
    const next = { ...prev, mode: 'style' };
    lookRef.current = next;
    setLook(next);
  }, []);

  const onStyleStrengthChange = useCallback((value) => {
    const prev = lookRef.current;
    if (prev.mode === 'reference') return;
    const next = { ...prev, styleStrength: value };
    lookRef.current = next;
    setLook(next);
  }, []);

  const onRefStrengthChange = useCallback((value) => {
    if (!referenceRef.current) return;
    const prev = lookRef.current;
    const switching = prev.mode !== 'reference';
    const next = { ...prev, mode: 'reference', refStrength: value };
    lookRef.current = next;
    setLook(next);
    if (switching) {
      const clean = zeroManual();
      manualRef.current = clean;
      setManual(clean);
    }
  }, []);

  const applyReference = useCallback(() => {
    if (!referenceRef.current) return;
    const prev = lookRef.current;
    const next = { ...prev, mode: 'reference' };
    const clean = zeroManual();
    lookRef.current = next;
    manualRef.current = clean;
    setLook(next);
    setManual(clean);
    setInspectorTab('reference');
    setMobileTab('reference');
  }, []);

  const clearReference = useCallback(() => {
    refSeqRef.current++;
    referenceRef.current = null;
    setReference(null);
    setRefLoading(false);
    const prev = lookRef.current;
    if (prev.mode === 'reference') {
      const next = { ...prev, mode: 'style' };
      const clean = zeroManual();
      lookRef.current = next;
      manualRef.current = clean;
      setLook(next);
      setManual(clean);
    }
    showToast('已清除参考图，回到风格模式', 'info');
  }, [showToast]);

  // ————————————————— 参考图 —————————————————
  const handleReferenceBlob = useCallback(async (blob, meta = {}) => {
    const seq = ++refSeqRef.current;
    setRefLoading(true);
    try {
      const info = await loadPreviewPixels(blob, 640);
      const engine = engineRef.current;
      if (!engine) throw new Error('调色引擎尚未就绪');
      const analyzed = await engine.analyze(info.pixels, info.width, info.height, false);
      if (seq !== refSeqRef.current) return;
      const thumb = scalePixels(info.pixels, info.width, info.height, 380);
      const thumbUrl = pixelsToDataUrl(thumb.pixels, thumb.width, thumb.height, 'image/jpeg', 0.85);
      const ref = {
        id: `r${++refIdSeq.current}`,
        name: meta.name || blob.name || '参考图',
        desc: analyzed.desc,
        profile: analyzed.profile,
        thumbUrl,
        width: info.width,
        height: info.height,
      };
      const nextLook = { ...lookRef.current, mode: 'reference' };
      const clean = zeroManual();
      referenceRef.current = ref;
      lookRef.current = nextLook;
      manualRef.current = clean;
      setReference(ref);
      setLook(nextLook);
      setManual(clean);
      setInspectorTab('reference');
      setMobileTab('reference');
      setRefLoading(false);
      showToast(`已提取「${ref.name}」的色调并应用`, 'success');
    } catch (err) {
      if (seq !== refSeqRef.current) return;
      setRefLoading(false);
      showToast(`参考图分析失败：${err && err.message ? err.message : '无法读取图片'}`, 'error');
    }
  }, [showToast]);

  const onReferenceInputChange = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!isImageFile(file)) {
      showToast('请选择图片作为参考图', 'error');
      return;
    }
    handleReferenceBlob(file, { name: file.name });
  };

  const handlePickRefExample = async (exampleId) => {
    const ex = REF_EXAMPLES.find((item) => item.id === exampleId);
    if (!ex) return;
    setRefLoading(true);
    try {
      const res = await fetch(asset(ex.src));
      if (!res.ok) throw new Error('示例参考图加载失败');
      const blob = await res.blob();
      await handleReferenceBlob(blob, { name: `示例 · ${ex.name}` });
    } catch (err) {
      setRefLoading(false);
      showToast(err && err.message ? err.message : '示例参考图加载失败', 'error');
    }
  };

  const handleReferenceDrop = useCallback((file) => {
    if (!file) return;
    if (!isImageFile(file)) {
      showToast('请拖入一张图片作为参考图', 'error');
      return;
    }
    handleReferenceBlob(file, { name: file.name });
  }, [handleReferenceBlob, showToast]);

  // ————————————————— 手动精修 —————————————————
  const onManualChange = useCallback((key, value) => {
    setManual((prev) => {
      const next = { ...prev, [key]: value };
      manualRef.current = next;
      return next;
    });
  }, []);
  const resetManual = useCallback(() => {
    const clean = zeroManual();
    manualRef.current = clean;
    setManual(clean);
  }, []);

  const resetAll = useCallback(() => {
    const prev = lookRef.current;
    const next = { mode: 'style', presetId: 'auto', styleStrength: getPreset('auto').defaultStrength, refStrength: prev.refStrength };
    const clean = zeroManual();
    lookRef.current = next;
    manualRef.current = clean;
    setLook(next);
    setManual(clean);
    setCompare(false);
    setComparePos(50);
    showToast('已恢复到智能调色', 'info');
  }, [showToast]);

  const toggleCompare = useCallback(() => {
    setCompare((prev) => {
      const next = !prev;
      if (next) setComparePos(50);
      return next;
    });
  }, []);

  // ————————————————— 返回首页（按钮 / 浏览器后退 / Android 返回键） —————————————————
  const resetToHome = useCallback(() => {
    loadSeqRef.current++;
    refSeqRef.current++;
    gradeReqRef.current++;
    photoRef.current = null;
    referenceRef.current = null;
    analysisRef.current = null;
    const nextLook = defaultLook(lookRef.current ? lookRef.current.refStrength : 75);
    const cleanManual = zeroManual();
    lookRef.current = nextLook;
    manualRef.current = cleanManual;
    exportBusyRef.current = false;
    dragDepthRef.current = 0;

    setPhoto(null);
    setAnalysis(null);
    setThumbnails({});
    setReference(null);
    setLook(nextLook);
    setManual(cleanManual);
    setResult(null);
    setIsGrading(false);
    setLoading(null);
    setLoadingSampleId(null);
    setRefLoading(false);
    setCompare(false);
    setComparePos(50);
    setCategory('featured');
    setInspectorTab('adjust');
    setMobileTab('styles');
    setExportOpen(false);
    setExportBusy(false);
    setExportProgress(0);
    setExportStep('');
    setDragOver(false);
    setToast(null);
    if (photoInputRef.current) photoInputRef.current.value = '';
    if (refInputRef.current) refInputRef.current.value = '';
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const goHome = useCallback(() => {
    if (exportBusyRef.current) {
      showToast('正在导出照片，请稍候再返回首页', 'info');
      return;
    }
    const inEditorState = Boolean(window.history.state && window.history.state.lumitone === 'editor');
    resetToHome();
    // 清掉编辑器对应的历史记录，浏览器后退 / Android 返回键才能形成「编辑器 → 首页」的闭环
    if (inEditorState) window.history.back();
  }, [resetToHome, showToast]);

  useEffect(() => {
    // 给首页一个干净的历史基线，避免残留 hash 影响首次进入编辑器
    if (!window.history.state || !window.history.state.lumitone) {
      window.history.replaceState({ lumitone: 'home' }, '', `${window.location.pathname}${window.location.search}`);
    }
    const onPopState = () => {
      const state = window.history.state;
      if (state && state.lumitone === 'editor') return;
      if (!photoRef.current) return;
      if (exportBusyRef.current) {
        window.history.pushState({ lumitone: 'editor' }, '', '#editor');
        showToast('正在导出照片，请稍候再返回首页', 'info');
        return;
      }
      resetToHome();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [resetToHome, showToast]);

  useEffect(() => {
    if (!photo) return;
    if (!(window.history.state && window.history.state.lumitone === 'editor')) {
      window.history.pushState({ lumitone: 'editor' }, '', '#editor');
    }
  }, [photo]);

  // ————————————————— 导出 —————————————————
  const openExport = useCallback(() => {
    if (!analysisRef.current) return;
    setExportProgress(0);
    setExportStep('');
    setExportOpen(true);
  }, []);

  const closeExport = useCallback(() => {
    if (exportBusyRef.current) return;
    setExportOpen(false);
  }, []);

  const performExport = useCallback(async () => {
    if (exportBusyRef.current) return;
    const currentPhoto = photo;
    const currentAnalysis = analysis;
    const engine = engineRef.current;
    if (!currentPhoto || !currentAnalysis || !engine) return;

    exportBusyRef.current = true;
    setExportBusy(true);
    setExportProgress(4);
    setExportStep('正在载入原图并生成导出尺寸…');
    try {
      await nextFrame();
      const full = await makeExportPixels(currentPhoto.blob, currentPhoto.origW, currentPhoto.origH, EXPORT_MAX_SIDE);
      setExportProgress(26);
      setExportStep('正在按导出分辨率重新调色…');
      await nextFrame();

      const recipe = buildRecipe(look, manual, currentAnalysis, reference, currentPhoto.id);
      const graded = await engine.grade(full.pixels, full.width, full.height, recipe);
      setExportProgress(64);
      setExportStep('正在编码图片…');
      await nextFrame();

      const fmt = exportFormat === 'png' ? 'png' : 'jpg';
      const mime = fmt === 'png' ? 'image/png' : 'image/jpeg';
      const outPixels = new Uint8ClampedArray(graded.buffer);
      const outBlob = await pixelsToBlob(outPixels, graded.width, graded.height, mime, exportQuality / 100);
      setExportProgress(84);
      setExportStep('正在准备保存…');
      const dataUrl = await blobToDataUrl(outBlob);
      setExportProgress(93);

      const base = sanitizeFilename(currentPhoto.name);
      const slug = look.mode === 'reference' && reference ? 'ref' : getPreset(look.presetId).id;
      const filename = `${base}_LumiTone_${slug}.${fmt}`;
      setExportStep('正在保存文件…');
      const saved = await saveExportFile({ dataUrl, filename, mime });
      if (saved.canceled) {
        setExportBusy(false);
        exportBusyRef.current = false;
        setExportProgress(0);
        setExportStep('');
        return;
      }
      setExportProgress(100);
      setExportBusy(false);
      exportBusyRef.current = false;
      setExportOpen(false);
      if (saved.kind === 'desktop') {
        showToast(`已保存到：${saved.path}`, 'success');
      } else if (saved.kind === 'android') {
        showToast(`已保存到相册 · ${saved.location}`, 'success');
      } else {
        showToast(`已导出 ${filename}（${graded.width} × ${graded.height}），请查看浏览器下载`, 'success');
      }
    } catch (err) {
      setExportBusy(false);
      exportBusyRef.current = false;
      setExportProgress(0);
      setExportStep('');
      showToast(`导出失败：${err && err.message ? err.message : '未知错误'}`, 'error');
    }
  }, [photo, analysis, look, manual, reference, exportFormat, exportQuality, showToast]);

  // ————————————————— 全局快捷键与拖拽 —————————————————
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = (e.key || '').toLowerCase();
      if (mod && key === 'o') {
        e.preventDefault();
        if (!loading) handlePickPhoto();
      } else if (mod && key === 's') {
        e.preventDefault();
        if (photo && analysis && !exportBusyRef.current) openExport();
      } else if (!mod && key === 'c' && photo && !exportOpen) {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        toggleCompare();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loading, photo, analysis, exportOpen, handlePickPhoto, openExport, toggleCompare]);

  useEffect(() => {
    // 捕获阶段先清理拖拽态：即使某个区域（如参考图面板）拦截了 drop，遮罩也不会残留
    const resetDrag = () => {
      dragDepthRef.current = 0;
      setDragOver(false);
    };
    window.addEventListener('drop', resetDrag, true);
    window.addEventListener('dragend', resetDrag, true);
    return () => {
      window.removeEventListener('drop', resetDrag, true);
      window.removeEventListener('dragend', resetDrag, true);
    };
  }, []);

  useEffect(() => {
    const hasFiles = (e) => Boolean(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));
    const onDragEnter = (e) => {
      if (!hasFiles(e)) return;
      dragDepthRef.current += 1;
      setDragOver(true);
    };
    const onDragOver = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = (e) => {
      if (!hasFiles(e)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragOver(false);
    };
    const onDrop = (e) => {
      dragDepthRef.current = 0;
      setDragOver(false);
      if (e.defaultPrevented) return;
      const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      if (!files.length) return;
      e.preventDefault();
      const file = files.find(isImageFile) || files[0];
      handlePhotoFile(file);
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handlePhotoFile]);

  // ————————————————— 衍生展示数据 —————————————————
  const manualDirty = useMemo(() => !isManualNeutral(manual), [manual]);
  const lookSummary = useMemo(() => {
    if (look.mode === 'reference' && reference) {
      return { title: '参考图取色', detail: `${reference.name} · ${look.refStrength}%` };
    }
    const preset = getPreset(look.presetId);
    return {
      title: preset.name,
      detail: preset.special === 'original' ? '未调色' : `${preset.en} · ${look.styleStrength}%`,
    };
  }, [look, reference]);

  const lookLabel = look.mode === 'reference' && reference
    ? `参考图取色（${reference.name}，${look.refStrength}%）`
    : `${getPreset(look.presetId).name}（${look.styleStrength}%）`;

  const styleProps = {
    category,
    onCategoryChange: setCategory,
    presetId: look.presetId,
    lookMode: look.mode,
    styleStrength: look.styleStrength,
    onSelectPreset: selectPreset,
    onStyleStrengthChange,
    thumbnails,
    reference,
    onUseStyle: useStyleMode,
  };

  const referenceProps = {
    reference,
    lookMode: look.mode,
    refStrength: look.refStrength,
    refLoading,
    onUploadClick: () => refInputRef.current && refInputRef.current.click(),
    onPickExample: handlePickRefExample,
    onApply: applyReference,
    onClear: clearReference,
    onStrengthChange: onRefStrengthChange,
    onDropFile: handleReferenceDrop,
  };

  const adjustProps = {
    manual,
    onChange: onManualChange,
    onReset: resetManual,
  };

  const stageProps = photo ? {
    photo,
    result,
    compare,
    comparePos,
    onToggleCompare: toggleCompare,
    onComparePos: setComparePos,
    isGrading,
    loading: null,
    onResetAll: resetAll,
    lookSummary,
    manualDirty,
  } : null;

  return (
    <div className={`app ${isMobile ? 'is-mobile' : 'is-desktop'}`}>
      <TopBar
        hasPhoto={Boolean(photo)}
        canExport={Boolean(photo && analysis && !loading)}
        onPickPhoto={handlePickPhoto}
        onExport={openExport}
        onHome={goHome}
      />

      {!photo ? (
        <Landing
          samples={SAMPLES}
          onPickPhoto={handlePickPhoto}
          onPickSample={handlePickSample}
          loadingSampleId={loadingSampleId}
        />
      ) : isMobile ? (
        <div className="editor editor-mobile">
          <PhotoStage {...stageProps} desktop={false} />
          <div className="mobile-dock">
            <div className="mobile-tabs" role="tablist" aria-label="编辑面板">
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'styles'}
                className={mobileTab === 'styles' ? 'is-active' : ''}
                onClick={() => setMobileTab('styles')}
                data-testid="mtab-styles"
              >
                <Palette size={16} aria-hidden="true" />
                风格
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'reference'}
                className={mobileTab === 'reference' ? 'is-active' : ''}
                onClick={() => setMobileTab('reference')}
                data-testid="mtab-reference"
              >
                <Images size={16} aria-hidden="true" />
                参考图
                {reference ? <i className={`tab-dot ${look.mode === 'reference' ? 'is-on' : ''}`} /> : null}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'adjust'}
                className={mobileTab === 'adjust' ? 'is-active' : ''}
                onClick={() => setMobileTab('adjust')}
                data-testid="mtab-adjust"
              >
                <SlidersHorizontal size={16} aria-hidden="true" />
                精修
                {manualDirty ? <i className="tab-dot is-on" /> : null}
              </button>
            </div>

            {mobileTab === 'styles' ? (
              <div className="mobile-styles-tab">
                <div className="mobile-styles-top">
                  <StyleDescription lookMode={look.mode} presetId={look.presetId} reference={reference} />
                  <CategoryBar category={category} onCategoryChange={setCategory} />
                </div>
                <div className="mobile-styles-scroll">
                  <StyleGrid
                    items={listPresets(category)}
                    presetId={look.presetId}
                    lookMode={look.mode}
                    thumbnails={thumbnails}
                    onSelectPreset={selectPreset}
                  />
                </div>
                <div className="mobile-strength">
                  <StyleStrengthBlock
                    lookMode={look.mode}
                    presetId={look.presetId}
                    styleStrength={look.styleStrength}
                    onStyleStrengthChange={onStyleStrengthChange}
                    reference={reference}
                  />
                </div>
              </div>
            ) : mobileTab === 'reference' ? (
              <div className="mobile-pane-scroll" key={`ref-${reference ? reference.id : 'empty'}`}>
                <ReferencePanel {...referenceProps} />
              </div>
            ) : (
              <div className="mobile-pane-scroll" key="adjust">
                <AdjustPanel {...adjustProps} />
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="editor editor-desktop">
          <aside className="panel style-panel">
            <StylePanel {...styleProps} />
          </aside>

          <PhotoStage {...stageProps} desktop />

          <aside className="panel inspector">
            <div className="inspector-tabs" role="tablist" aria-label="精修与参考图">
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'adjust'}
                className={inspectorTab === 'adjust' ? 'is-active' : ''}
                onClick={() => setInspectorTab('adjust')}
                data-testid="tab-adjust"
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                精修
                {manualDirty ? <i className="tab-dot is-on" /> : null}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'reference'}
                className={inspectorTab === 'reference' ? 'is-active' : ''}
                onClick={() => setInspectorTab('reference')}
                data-testid="tab-reference"
              >
                <Images size={15} aria-hidden="true" />
                参考图
                {reference ? <i className={`tab-dot ${look.mode === 'reference' ? 'is-on' : ''}`} /> : null}
              </button>
            </div>
            <div className="inspector-body" key={inspectorTab === 'reference' ? `ref-${reference ? reference.id : 'empty'}` : 'adjust'}>
              {inspectorTab === 'adjust' ? <AdjustPanel {...adjustProps} /> : <ReferencePanel {...referenceProps} />}
            </div>
          </aside>
        </div>
      )}

      <input
        ref={photoInputRef}
        className="visually-hidden"
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        onChange={onPhotoInputChange}
        data-testid="photo-input"
      />
      <input
        ref={refInputRef}
        className="visually-hidden"
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        onChange={onReferenceInputChange}
        data-testid="ref-input"
      />

      {loading ? (
        <div className="boot-overlay" role="status">
          <div className="loading-card big">
            <Spinner size={26} />
            <span>{loading}</span>
          </div>
        </div>
      ) : null}

      {dragOver ? (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-card">
            <ImagePlus size={34} />
            <strong>松开鼠标，导入照片</strong>
            <span>照片会直接载入编辑器并自动调色</span>
          </div>
        </div>
      ) : null}

      {photo && analysis ? (
        <ExportModal
          open={exportOpen}
          busy={exportBusy}
          progress={exportProgress}
          stepText={exportStep}
          photo={photo}
          lookLabel={lookLabel}
          manualDirty={manualDirty}
          format={exportFormat}
          quality={exportQuality}
          maxSide={EXPORT_MAX_SIDE}
          onFormatChange={setExportFormat}
          onQualityChange={setExportQuality}
          onClose={closeExport}
          onConfirm={performExport}
        />
      ) : null}

      <Toast toast={toast} onClose={dismissToast} />
    </div>
  );
}