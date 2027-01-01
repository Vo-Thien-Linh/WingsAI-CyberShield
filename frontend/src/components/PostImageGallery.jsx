import ZoomableImage from './ZoomableImage';

export default function PostImageGallery({ imageUrls, fallback, altTexts = null }) {
  const images = Array.isArray(imageUrls) && imageUrls.length ? imageUrls : [fallback].filter(Boolean);
  if (!images.length) return null;
  const getAlt = (index) => {
    const custom = Array.isArray(altTexts) ? String(altTexts[index] || '').trim() : '';
    return {
      text: custom || (images.length === 1 ? 'Ảnh đính kèm bài viết' : `Ảnh đính kèm bài viết ${index + 1}`),
      hasCustom: Boolean(custom),
    };
  };

  if (images.length === 1) {
    const alt = getAlt(0);
    return (
      <div className="relative flex min-w-0 w-full items-center justify-center bg-white dark:bg-slate-900">
        <ZoomableImage src={images[0]} alt={alt.text} wrapperClassName="w-full"
          className="block h-auto max-h-[min(68vh,640px)] w-full object-contain" />
        {alt.hasCustom && (
          <span
            title={alt.text}
            className="absolute bottom-2 left-2 rounded-md bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white"
          >
            ALT
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="grid min-w-0 grid-cols-2 gap-1 bg-slate-100 dark:bg-slate-800">
      {images.map((src, index) => {
        const alt = getAlt(index);
        return (
          <div key={src} className="relative">
            <ZoomableImage src={src} alt={alt.text}
              wrapperClassName="w-full rounded-none bg-slate-100 dark:bg-slate-800"
              className="block h-40 w-full object-contain sm:h-52" />
            {alt.hasCustom && (
              <span
                title={alt.text}
                className="absolute bottom-1.5 left-1.5 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white"
              >
                ALT
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
