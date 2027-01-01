import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export function ImageLightbox({ src, alt = 'Ảnh', onClose }) {
  const closeRef = useRef(null);
  const closeCallback = useRef(onClose);
  closeCallback.current = onClose;

  useEffect(() => {
    if (!src) return;
    const previousFocus = document.activeElement;
    closeRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeCallback.current();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [src]);

  if (!src || typeof document === 'undefined') return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Xem ảnh: ${alt}`}
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/85 p-4 sm:p-8"
      onClick={(event) => { event.stopPropagation(); onClose(); }}
    >
      <button
        ref={closeRef}
        type="button"
        aria-label="Đóng ảnh"
        onClick={(event) => { event.stopPropagation(); onClose(); }}
        className="absolute right-4 top-4 z-10 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white"
      >
        <X className="h-5 w-5" />
      </button>
      <img src={src} alt={alt} className="max-h-[90vh] max-w-full object-contain" onClick={(event) => event.stopPropagation()} />
    </div>,
    document.body
  );
}

export default function ZoomableImage({ src, alt = 'Ảnh', className = '', wrapperClassName = '' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={`Phóng to: ${alt}`}
        onClick={(event) => { event.stopPropagation(); setOpen(true); }}
        className={`block max-w-full cursor-zoom-in rounded-lg text-left focus-visible:outline-2 focus-visible:outline-blue-500 ${wrapperClassName}`}
      >
        <img src={src} alt={alt} className={className} loading="lazy" decoding="async" />
      </button>
      {open && <ImageLightbox src={src} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}
