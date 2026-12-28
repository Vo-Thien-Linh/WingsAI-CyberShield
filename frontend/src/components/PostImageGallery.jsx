import ZoomableImage from './ZoomableImage';

export default function PostImageGallery({ imageUrls, fallback }) {
  const images = Array.isArray(imageUrls) && imageUrls.length ? imageUrls : [fallback].filter(Boolean);
  if (!images.length) return null;
  if (images.length === 1) {
    return (
      <div className="relative flex min-w-0 w-full items-center justify-center bg-white dark:bg-slate-900">
        <ZoomableImage src={images[0]} alt="Ảnh đính kèm bài viết" wrapperClassName="w-full"
          className="block h-auto max-h-[min(68vh,640px)] w-full object-contain" />
      </div>
    );
  }
  return (
    <div className="grid min-w-0 grid-cols-2 gap-1 bg-slate-100 dark:bg-slate-800">
      {images.map((src, index) => (
        <ZoomableImage key={src} src={src} alt={'Ảnh đính kèm bài viết ' + (index + 1)}
          wrapperClassName="w-full rounded-none bg-slate-100 dark:bg-slate-800"
          className="block h-40 w-full object-contain sm:h-52" />
      ))}
    </div>
  );
}
