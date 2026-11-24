import { useEffect, useRef, useState, useCallback } from 'react';
import { Printer, X, ZoomIn, Maximize2, MoreVertical, Minimize2, RotateCcw } from 'lucide-react';
import { PRINT_PREVIEW_EVENT } from '../utils/printPreview';

/**
 * Global Full-Screen Print Preview Modal
 * - Slim neutral top bar with compact Print, 3-dots (⋮) overflow menu, and Close.
 * - Automatically fits BOTH width and height on open so the entire sheet
 *   (including Total / Coursework columns) is visible without scrollbars.
 * - Measures inner tables/sheets accurately even if wrapped in scroll containers.
 * - Preserves crisp unscaled @page printing via iframe.contentWindow.print().
 */
export default function GlobalPrintPreviewModal() {
  const [payload, setPayload] = useState(null);
  // 'fit-all' (default: full width & height) | 'fit-width' | 'zoom'
  const [viewMode, setViewMode] = useState('fit-all');
  const [menuOpen, setMenuOpen] = useState(false);
  const [containerSize, setContainerSize] = useState({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.innerHeight - 44 : 720,
  });
  const [contentSize, setContentSize] = useState({ width: 794, height: 1123 });

  const containerRef = useRef(null);
  const iframeRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    const onOpen = (e) => {
      const detail = e?.detail;
      if (!detail || !detail.html) return;
      const defaultWidth = detail.widthPx || (detail.landscape ? 1122 : 794);
      setContentSize({ width: defaultWidth, height: detail.landscape ? 794 : 1123 });
      setViewMode('fit-all');
      setMenuOpen(false);
      setPayload(detail);
    };
    window.addEventListener(PRINT_PREVIEW_EVENT, onOpen);
    return () => window.removeEventListener(PRINT_PREVIEW_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!payload) return;
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      setContainerSize({
        width: el.clientWidth || window.innerWidth,
        height: el.clientHeight || Math.max(300, window.innerHeight - 44),
      });
    };
    updateSize();

    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateSize);
      ro.observe(el);
    }
    window.addEventListener('resize', updateSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [payload]);

  // Close 3-dots menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  const measureIframeContent = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc || !doc.body) return;

      // Unwrap any scroll container inside iframe so tables report full natural width
      doc.querySelectorAll('.control-grade-table-container, .preview-scroll-wrapper, .table-responsive').forEach((wrap) => {
        wrap.style.overflow = 'visible';
        wrap.style.maxWidth = 'none';
      });

      // Ensure zero-padding print documents (e.g. ScannerTab) have symmetrical screen margins
      // inside the preview card without affecting actual @media print output
      if (!doc.getElementById('anwar-preview-screen-pad')) {
        const cs = doc.defaultView?.getComputedStyle(doc.body);
        const padLeft = parseFloat(cs?.paddingLeft || '0') || 0;
        const padRight = parseFloat(cs?.paddingRight || '0') || 0;
        if (padLeft < 6 || padRight < 6) {
          const st = doc.createElement('style');
          st.id = 'anwar-preview-screen-pad';
          st.textContent = '@media screen { body { padding: 12px 16px !important; box-sizing: border-box !important; } }';
          doc.head?.appendChild(st);
        }
      }

      // Inject double-click zoom toggle inside iframe document
      if (!doc.body.dataset.dblclickBound) {
        doc.body.dataset.dblclickBound = '1';
        doc.body.style.cursor = 'zoom-in';
        doc.addEventListener('dblclick', () => {
          window.dispatchEvent(new CustomEvent('app:toggle-print-preview-zoom'));
        });
      }

      const baseWidth = payload?.widthPx || (payload?.landscape ? 1122 : 794);

      // Measure inner tables & sheet wrappers without adding artificial +24px feedback growth
      let maxInnerW = 0;
      let maxInnerH = 0;
      doc.querySelectorAll('table, .control-grade-table, .sheet-page, .print-page, .notice-page, .notice-frame').forEach((node) => {
        const w = Math.max(node.scrollWidth || 0, Math.ceil(node.getBoundingClientRect().width || 0));
        const h = Math.max(node.scrollHeight || 0, Math.ceil(node.getBoundingClientRect().height || 0));
        if (w > maxInnerW) maxInnerW = w;
        if (h > maxInnerH) maxInnerH = h;
      });

      const measuredW = Math.max(
        baseWidth,
        doc.documentElement.scrollWidth || 0,
        doc.body.scrollWidth || 0,
        maxInnerW
      );
      const measuredH = Math.max(
        400,
        doc.documentElement.scrollHeight || 0,
        doc.body.scrollHeight || 0,
        maxInnerH
      );
      setContentSize({ width: measuredW, height: measuredH });
    } catch {
      // Ignore cross-frame measurement issues
    }
  }, [payload]);

  useEffect(() => {
    const onToggleZoom = () => setViewMode((m) => (m === 'zoom' ? 'fit-all' : 'zoom'));
    window.addEventListener('app:toggle-print-preview-zoom', onToggleZoom);
    return () => window.removeEventListener('app:toggle-print-preview-zoom', onToggleZoom);
  }, []);

  useEffect(() => {
    if (!payload) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (menuOpen) setMenuOpen(false);
        else setPayload(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [payload, menuOpen]);

  const handlePrint = () => {
    const iframe = iframeRef.current;
    if (!iframe || !iframe.contentWindow) return;
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  };

  if (!payload) return null;

  const pad = 16;
  const availableW = Math.max(260, containerSize.width - pad);
  const availableH = Math.max(240, containerSize.height - pad);

  const singlePageH = payload.landscape ? 794 : 1123;
  const isMultiPage = contentSize.height > singlePageH * 1.25;
  const targetFitH = isMultiPage ? singlePageH : contentSize.height;

  const scaleW = availableW / Math.max(1, contentSize.width);
  const scaleH = availableH / Math.max(1, targetFitH);
  const fitAllScale = Math.min(1, scaleW, scaleH);
  const fitWidthScale = Math.min(1, scaleW);

  let activeScale = fitAllScale;
  if (viewMode === 'fit-width') {
    activeScale = fitWidthScale;
  } else if (viewMode === 'zoom') {
    activeScale = Math.max(1.15, fitWidthScale * 1.35);
  }

  const scaledWidth = Math.ceil(contentSize.width * activeScale);
  const scaledHeight = Math.ceil(contentSize.height * activeScale);
  const needsScroll = viewMode !== 'fit-all' || scaledWidth > availableW + 2 || scaledHeight > availableH + 2;

  return (
    <div
      className="no-print"
      data-print-preview-open="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        backgroundColor: '#e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        width: '100vw',
        height: '100vh',
        direction: 'rtl',
      }}
    >
      {/* Slim Neutral Top Bar (38px) — No thick blue banner */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
          height: '40px',
          minHeight: '40px',
          padding: '0 12px',
          background: '#f8fafc',
          color: '#0f172a',
          borderBottom: '1px solid #cbd5e1',
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <span
            style={{
              fontWeight: 800,
              fontSize: '13px',
              color: '#0f172a',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {payload.title || 'معاينة قبل الطباعة'}
          </span>
          <span
            style={{
              fontSize: '11px',
              background: '#e2e8f0',
              color: '#334155',
              padding: '2px 7px',
              borderRadius: '999px',
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            {Math.round(activeScale * 100)}%
          </span>
        </div>

        {/* Left compact controls: Print + 3-dots menu + Close */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={handlePrint}
            style={{
              height: '30px',
              padding: '0 12px',
              borderRadius: '6px',
              border: 'none',
              background: '#15803d',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: '12.5px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <Printer size={14} />
            <span>طباعة</span>
          </button>

          {/* 3-Dots Overflow Menu for secondary view options */}
          <div ref={menuRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              title="خيارات المعاينة"
              aria-label="خيارات المعاينة"
              style={{
                height: '30px',
                width: '30px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: menuOpen ? '#e2e8f0' : '#ffffff',
                color: '#334155',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <MoreVertical size={16} />
            </button>

            {menuOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '34px',
                  left: 0,
                  minWidth: '195px',
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  boxShadow: '0 10px 25px rgba(15, 23, 42, 0.16)',
                  padding: '4px',
                  zIndex: 50,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '2px',
                }}
              >
                <button
                  type="button"
                  onClick={() => { setViewMode('fit-all'); setMenuOpen(false); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    width: '100%',
                    padding: '7px 10px',
                    border: 'none',
                    borderRadius: '6px',
                    background: viewMode === 'fit-all' ? '#eff6ff' : 'transparent',
                    color: viewMode === 'fit-all' ? '#1d4ed8' : '#1e293b',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textAlign: 'right',
                  }}
                >
                  <Minimize2 size={14} />
                  <span>ملاءمة كاملة (عرض وارتفاع)</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setViewMode('fit-width'); setMenuOpen(false); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    width: '100%',
                    padding: '7px 10px',
                    border: 'none',
                    borderRadius: '6px',
                    background: viewMode === 'fit-width' ? '#eff6ff' : 'transparent',
                    color: viewMode === 'fit-width' ? '#1d4ed8' : '#1e293b',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textAlign: 'right',
                  }}
                >
                  <Maximize2 size={14} />
                  <span>ملاءمة عرض الشاشة</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setViewMode('zoom'); setMenuOpen(false); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    width: '100%',
                    padding: '7px 10px',
                    border: 'none',
                    borderRadius: '6px',
                    background: viewMode === 'zoom' ? '#eff6ff' : 'transparent',
                    color: viewMode === 'zoom' ? '#1d4ed8' : '#1e293b',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textAlign: 'right',
                  }}
                >
                  <ZoomIn size={14} />
                  <span>تكبير الكشف</span>
                </button>
                <button
                  type="button"
                  onClick={() => { measureIframeContent(); setViewMode('fit-all'); setMenuOpen(false); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    width: '100%',
                    padding: '7px 10px',
                    border: 'none',
                    borderRadius: '6px',
                    background: 'transparent',
                    color: '#475569',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    textAlign: 'right',
                  }}
                >
                  <RotateCcw size={14} />
                  <span>إعادة ضبط الملاءمة</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setPayload(null)}
            title="إغلاق المعاينة"
            aria-label="إغلاق المعاينة"
            style={{
              height: '30px',
              width: '30px',
              borderRadius: '6px',
              border: '1px solid #fecaca',
              background: '#fef2f2',
              color: '#dc2626',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Auto-Fit Canvas (Zero scrollbars on default fit-all) */}
      <div
        ref={containerRef}
        style={{
          flex: 1,
          overflow: needsScroll ? 'auto' : 'hidden',
          padding: '8px',
          display: 'flex',
          alignItems: needsScroll ? 'flex-start' : 'center',
          justifyContent: 'center',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        <div
          style={{
            width: `${scaledWidth}px`,
            height: `${scaledHeight}px`,
            position: 'relative',
            background: '#ffffff',
            boxShadow: '0 6px 24px rgba(15, 23, 42, 0.14)',
            borderRadius: '4px',
            overflow: 'hidden',
            flexShrink: 0,
          }}
        >
          <iframe
            ref={iframeRef}
            title={payload.title || 'Print Preview'}
            srcDoc={payload.html}
            onLoad={() => {
              measureIframeContent();
              setTimeout(measureIframeContent, 180);
            }}
            style={{
              width: `${contentSize.width}px`,
              height: `${contentSize.height}px`,
              border: 'none',
              transform: `scale(${activeScale})`,
              transformOrigin: 'top right',
              display: 'block',
              background: '#ffffff',
            }}
          />
        </div>
      </div>
    </div>
  );
}
