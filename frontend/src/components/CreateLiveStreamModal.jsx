import { isLiveCameraOffRemembered, rememberLiveCameraOff, isLiveMicOffRemembered, rememberLiveMicOff } from '../utils/liveCameraPreference';
import React, { useState, useRef, useEffect } from 'react';
import { Radio, Video, VideoOff, Mic, MicOff, X, Sparkles, ShieldCheck } from 'lucide-react';
import { useTranslation } from '../utils/i18n';

function createSyntheticPreviewStream() {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');
  let frame = 0;
  const intervalId = setInterval(() => {
    frame += 1;
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.5, '#1e1b4b');
    grad.addColorStop(1, '#31102f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const radius = 56 + Math.sin(frame * 0.08) * 10;
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2 - 20, radius + 20, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2 - 20, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(99, 102, 241, 0.35)';
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WINGS LIVE STUDIO', canvas.width / 2, canvas.height / 2 + 75);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '16px sans-serif';
    ctx.fillText(
      new Date().toLocaleTimeString('vi-VN') + ' • Sẵn sàng phát sóng trực tiếp',
      canvas.width / 2,
      canvas.height / 2 + 108
    );
  }, 33);

  const stream = canvas.captureStream(30);
  stream.getTracks().forEach((track) => {
    const origStop = track.stop.bind(track);
    track.stop = () => {
      clearInterval(intervalId);
      origStop();
    };
  });
  return stream;
}

export default function CreateLiveStreamModal({
  isOpen = false,
  onClose,
  onCreateStream
}) {
  const { t, isEn } = useTranslation();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(isEn ? 'Casual Chat' : 'Giao lưu');
  const [previewStream, setPreviewStream] = useState(null);
  const [isCameraActive, setIsCameraActive] = useState(true);
  const [isMicActive, setIsMicActive] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isPreparingMedia, setIsPreparingMedia] = useState(false);

  const videoPreviewRef = useRef(null);
  const streamTransferredRef = useRef(false);
  const ownedStreamRef = useRef(null);
  const mediaGenerationRef = useRef(0);

  useEffect(() => {
    let activeStream = null;
    let isMounted = true;

    if (isOpen) {
      streamTransferredRef.current = false;
      ownedStreamRef.current = null;
      setIsCameraActive(false);
      setIsMicActive(false);
      setPreviewStream(null);
      setIsPreparingMedia(true);
      setTitle('');
      setDescription('');
      setCategory(isEn ? 'Casual Chat' : 'Giao lưu');
      setErrorMessage('');

      // Khởi động preview camera với tiered fallback
      const initCamera = async () => {
        const micOff = isLiveMicOffRemembered();
        if (isLiveCameraOffRemembered()) {
          let stream;
          try {
            stream = micOff ? new MediaStream() : await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
          } catch {
            stream = new MediaStream();
          }
          if (!isMounted) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }
          activeStream = stream;
          ownedStreamRef.current = stream;
          setPreviewStream(stream);
          setIsCameraActive(false);
          setIsMicActive(stream.getAudioTracks().length > 0);
          setIsPreparingMedia(false);
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: 960, max: 1280 },
              height: { ideal: 540, max: 720 },
              frameRate: { ideal: 30, max: 30 },
              facingMode: 'user'
            },
            audio: micOff ? false : {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true
            }
          });
          if (!isMounted) {
            stream.getTracks().forEach(t => t.stop());
            return;
          }
          activeStream = stream;
          ownedStreamRef.current = stream;
          setPreviewStream(stream);
          setIsCameraActive(true);
          setIsMicActive(!micOff && stream.getAudioTracks().length > 0);
        } catch (e1) {
          if (!isMounted) return;
          console.warn('Lỗi lấy cả camera và mic preview, thử chỉ lấy video:', e1);
          try {
            const videoOnly = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false
            });
            if (!isMounted) {
              videoOnly.getTracks().forEach(t => t.stop());
              return;
            }
            activeStream = videoOnly;
            ownedStreamRef.current = videoOnly;
            setPreviewStream(videoOnly);
            setIsCameraActive(true);
            setIsMicActive(false);
          } catch (e2) {
            console.warn('Sử dụng luồng phát sóng ảo dự phòng (HTTP hoặc thiết bị chưa có webcam):', e2);
            if (isMounted) {
              try {
                const synthetic = createSyntheticPreviewStream();
                activeStream = synthetic;
                ownedStreamRef.current = synthetic;
                setPreviewStream(synthetic);
                setIsCameraActive(true);
                setIsMicActive(false);
              } catch {
                setIsCameraActive(false);
              }
          }
          }
        } finally {
          if (isMounted) setIsPreparingMedia(false);
        }
      };

      initCamera();
    }

    return () => {
      isMounted = false;
      mediaGenerationRef.current += 1;
      const owned = ownedStreamRef.current || activeStream;
      if (owned && !streamTransferredRef.current) {
        owned.getTracks().forEach(track => track.stop());
      }
    };
  }, [isOpen]);

  // Đảm bảo gắn srcObject ngay khi videoPreviewRef sẵn sàng
  useEffect(() => {
    if (videoPreviewRef.current && previewStream) {
      videoPreviewRef.current.srcObject = previewStream;
      videoPreviewRef.current.play().catch(() => {});
    }
  }, [previewStream, isCameraActive]);

  const togglePreviewDevice = async (kind) => {
    if (isPreparingMedia || isLoading) return;
    const stream = ownedStreamRef.current;
    const tracks = stream ? (kind === 'video' ? stream.getVideoTracks() : stream.getAudioTracks()) : [];
    const active = kind === 'video' ? isCameraActive : isMicActive;
    const setActive = kind === 'video' ? setIsCameraActive : setIsMicActive;
    setErrorMessage('');
    if (active) {
      tracks.forEach((track) => { track.enabled = false; });
      setActive(false);
      if (kind === 'video') rememberLiveCameraOff(true);
      else rememberLiveMicOff(true);
      return;
    }
    const usable = tracks.filter((track) => track.readyState !== 'ended' && !track.muted);
    if (usable.length) {
      usable.forEach((track) => { track.enabled = true; });
      setActive(true);
      if (kind === 'video') rememberLiveCameraOff(false);
      else rememberLiveMicOff(false);
      return;
    }
    const generation = mediaGenerationRef.current;
    setIsPreparingMedia(true);
    try {
      const acquired = await navigator.mediaDevices.getUserMedia({ video: kind === 'video', audio: kind === 'audio' });
      if (generation !== mediaGenerationRef.current) {
        acquired.getTracks().forEach((track) => track.stop());
        return;
      }
      const target = stream || acquired;
      if (stream) {
        tracks.forEach((track) => { stream.removeTrack(track); track.stop(); });
        acquired.getTracks().forEach((track) => stream.addTrack(track));
      }
      ownedStreamRef.current = target;
      setPreviewStream(target);
      setActive(true);
      if (kind === 'video') rememberLiveCameraOff(false);
      else rememberLiveMicOff(false);
    } catch {
      if (generation === mediaGenerationRef.current) setErrorMessage(kind === 'video'
        ? (isEn ? 'Camera access is unavailable.' : 'Không thể truy cập camera. Vui lòng kiểm tra quyền trình duyệt.')
        : (isEn ? 'Microphone access is unavailable.' : 'Không thể truy cập micro. Vui lòng kiểm tra quyền trình duyệt.'));
    } finally {
      if (generation === mediaGenerationRef.current) setIsPreparingMedia(false);
    }
  };

  const handleModalClose = () => {
    if (isLoading) return;
    setPreviewStream(null);
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLoading || isPreparingMedia) return;
    if (!title.trim() || title.trim().length < 3) {
      setErrorMessage(isEn ? 'Live stream title must have at least 3 characters.' : 'Tiêu đề buổi live phải có ít nhất 3 ký tự.');
      return;
    }
    setErrorMessage('');
    setIsLoading(true);

    try {
      // Chuyển giao luồng camera đã mở sẵn sang LiveStreamModal để không bị ngắt quãng hoặc khóa camera
      await onCreateStream({
        title: title.trim(),
        description: description.trim(),
        category
      }, previewStream);
      streamTransferredRef.current = true;
      setPreviewStream(null);
      onClose();
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || err.message || 'Lỗi khi khởi tạo buổi live');
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fadeIn overflow-y-auto">
      <div className="relative flex max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-3xl sm:p-6">
        <button
          onClick={handleModalClose}
          disabled={isLoading}
          className="absolute top-4 right-4 sm:top-5 sm:right-5 w-8 h-8 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-white flex items-center justify-center transition"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex shrink-0 items-center gap-2 mb-4 sm:mb-5">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-600/20 dark:text-rose-500 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center">
            <Radio className="w-4 h-4 sm:w-5 sm:h-5 animate-pulse" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">{t('livestream.start_title')}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t('livestream.start_subtitle')}</p>
          </div>
        </div>

        {/* Khung Preview Video */}
        <div className="relative mb-3 flex h-[42dvh] min-h-[8rem] max-h-[26rem] w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
          {previewStream && isCameraActive ? (
            <video
              ref={(el) => {
                videoPreviewRef.current = el;
                if (el && previewStream && el.srcObject !== previewStream) {
                  el.srcObject = previewStream;
                  el.play().catch(() => {});
                }
              }}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover transform -scale-x-100"
            />
          ) : (
            <div className="text-center text-slate-500 text-xs">
              <VideoOff className="w-8 h-8 mx-auto mb-1 text-slate-500" />
              {isEn ? 'Camera is off' : 'Camera đang tắt'}
            </div>
          )}
          <div className="absolute bottom-2 left-2 px-2.5 py-1 bg-black/60 backdrop-blur-md rounded-full text-[11px] text-emerald-400 border border-white/10 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            {t('livestream.cyberbullying_active')}
          </div>
        </div>

        <div className="mb-4 flex shrink-0 flex-wrap gap-2" aria-label={isEn ? 'Media controls' : 'Điều khiển thiết bị'}>
          <button type="button" disabled={isPreparingMedia || isLoading} onClick={() => togglePreviewDevice('video')}
            aria-pressed={isCameraActive} className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${isCameraActive
              ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'}`}>
            {isCameraActive ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
            {isCameraActive ? (isEn ? 'Turn camera off' : 'Tắt camera') : (isEn ? 'Turn camera on' : 'Bật camera')}
          </button>
          <button type="button" disabled={isPreparingMedia || isLoading} onClick={() => togglePreviewDevice('audio')}
            aria-pressed={isMicActive} className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${isMicActive
              ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'}`}>
            {isMicActive ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            {isMicActive ? (isEn ? 'Mute microphone' : 'Tắt micro') : (isEn ? 'Unmute microphone' : 'Bật micro')}
          </button>
        </div>

        {errorMessage && (
          <div role="alert" className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-300 text-xs">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="shrink-0 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {t('livestream.stream_title')} <span className="text-rose-400">*</span>
            </label>
            <input
              id="input-livestream-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('livestream.stream_title_placeholder')}
              className="w-full bg-slate-50 border border-slate-200 dark:bg-slate-800 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">{t('livestream.category')}</label>
              <select
                id="select-livestream-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 dark:bg-slate-800 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              >
                <option value="Giao lưu">{t('livestream.category_chat')}</option>
                <option value="Học tập">{t('livestream.category_study')}</option>
                <option value="Tâm sự an toàn">{t('livestream.category_safe_talk')}</option>
                <option value="Giải trí lành mạnh">{t('livestream.category_entertainment')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">{t('livestream.description')}</label>
              <input
                id="input-livestream-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('livestream.description_placeholder')}
                className="w-full bg-slate-50 border border-slate-200 dark:bg-slate-800 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              id="btn-cancel-create-livestream"
              type="button"
              onClick={handleModalClose}
              disabled={isLoading}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition cursor-pointer"
            >
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <button
              id="btn-submit-create-livestream"
              type="submit"
              disabled={isLoading || isPreparingMedia || !title.trim()}
              className="px-6 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white flex items-center gap-2 transition shadow-lg shadow-rose-600/30 cursor-pointer"
            >
              <Radio className="w-4 h-4" />
              {isPreparingMedia ? (isEn ? 'Opening camera...' : 'Đang mở camera...') : isLoading ? t('livestream.starting') : t('livestream.start_btn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
