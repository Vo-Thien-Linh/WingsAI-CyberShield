import { isLiveCameraOffRemembered, rememberLiveCameraOff, isLiveMicOffRemembered, rememberLiveMicOff } from '../utils/liveCameraPreference';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Video, VideoOff, Mic, MicOff, PhoneOff, Users, ShieldAlert,
  Send, Heart, AlertTriangle, Radio, Sparkles, MessageSquare,
  Eye, X, ShieldCheck, Flag, Volume2, VolumeX, RefreshCw, Smile, Maximize2, Minimize2
} from 'lucide-react';
import { DEFAULT_AVATAR } from '../constants/defaults';
import { livestreamService } from '../services/livestreamService';
import { CALL_FILTERS, FaceFilterManager, preloadFaceFilterAi } from '../utils/faceFilterLogic';

const INTERACTIVE_STICKERS = [
  { emoji: '💖', name: 'Trái tim' },
  { emoji: '🔥', name: 'Bùng cháy' },
  { emoji: '🎉', name: 'Chúc mừng' },
  { emoji: '👑', name: 'Vương miện' },
  { emoji: '🐱', name: 'Mèo cưng' },
  { emoji: '🕶️', name: 'Siêu ngầu' },
  { emoji: '🥳', name: 'Quẩy lên' },
  { emoji: '🚀', name: 'Bay cao' },
  { emoji: '⭐', name: 'Ngôi sao' },
  { emoji: '💯', name: 'Tuyệt đối' },
  { emoji: '🌸', name: 'Hoa nở' },
  { emoji: '😂', name: 'Ha ha' },
  { emoji: '😍', name: 'Mê mẩn' },
  { emoji: '👏', name: 'Vỗ tay' },
  { emoji: '🛡️', name: 'Bảo vệ' }
];

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' }
];

function createSyntheticBroadcastStream(titleText = 'WINGS LIVE STREAM') {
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

    const radius = 64 + Math.sin(frame * 0.08) * 12;
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2 - 20, radius + 24, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2 - 20, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(99, 102, 241, 0.35)';
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(titleText, canvas.width / 2, canvas.height / 2 + 80);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '16px sans-serif';
    ctx.fillText(
      new Date().toLocaleTimeString('vi-VN') + ' • Đang phát trực tiếp',
      canvas.width / 2,
      canvas.height / 2 + 114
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

export default function LiveStreamModal({
  isOpen = false,
  mode = 'view', // 'broadcast' | 'view'
  session = null,
  currentUser = null,
  initialStream = null,
  onClose,
  onEndStream,
  onTerminateStream
}) {
  // Tự động nhận diện nếu người dùng hiện tại chính là Streamer của phòng phát sóng này
  const isHostStreamer = Boolean(
    mode === 'broadcast' ||
    (currentUser?.id && session?.streamer_id && String(session.streamer_id) === String(currentUser.id))
  );
  const effectiveMode = isHostStreamer ? 'broadcast' : 'view';
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setIsExpanded(false);
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  const [localStream, setLocalStream] = useState(initialStream);
  const [remoteStream, setRemoteStream] = useState(null);
  const [isViewerMuted, setIsViewerMuted] = useState(true);
  const [streamLoading, setStreamLoading] = useState(effectiveMode === 'view');
  const [streamerIsVideoOff, setStreamerIsVideoOff] = useState(false);
  const [streamerOnline, setStreamerOnline] = useState(true);
  const [hasCamera, setHasCamera] = useState(true);
  const [hasMic, setHasMic] = useState(true);
  const [cameraError, setCameraError] = useState(null);
  const [isMuted, setIsMuted] = useState(isLiveMicOffRemembered);
  const [isVideoOff, setIsVideoOff] = useState(isLiveCameraOffRemembered);
  const [viewerCount, setViewerCount] = useState(session?.viewer_count || 1);
  const [comments, setComments] = useState([]);
  const [inputComment, setInputComment] = useState('');
  const [nudgeAlert, setNudgeAlert] = useState(null);
  const nudgeTimerRef = useRef(null);
  const [floatingReactions, setFloatingReactions] = useState([]);
  const reactionTimers = useRef(new Set());
  const reactionSequence = useRef(0);

  useEffect(() => {
    if (!isOpen) {
      setLocalStream(null);
      localStreamRef.current = null;
      rawCameraStreamRef.current = null;
      return;
    }
    const timers = reactionTimers.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
      clearTimeout(nudgeTimerRef.current);
      cameraRequestGenerationRef.current += 1;
      cameraTogglePendingRef.current = false;
      micTogglePendingRef.current = false;
      ownedBroadcastStreamRef.current?.getTracks().forEach((track) => track.stop());
      ownedBroadcastStreamRef.current = null;
    };
  }, [isOpen, session?.id]);
  const [isTerminated, setIsTerminated] = useState(session?.status === 'TERMINATED_FOR_VIOLATION');
  const [terminationReason, setTerminationReason] = useState(session?.termination_reason || '');
  const [isStreamEnded, setIsStreamEnded] = useState(
    session?.status === 'ENDED' || Boolean(session?.ended_at)
  );
  const [streamEndedInfo, setStreamEndedInfo] = useState({
    message: session?.status === 'ENDED' ? 'Buổi phát trực tiếp đã kết thúc' : '',
    endedAt: session?.ended_at || null,
    streamerName: session?.streamer_name || 'Người phát sóng'
  });

  // Trạng thái Sticker & Hiệu ứng AR cho Camera
  const [activeFilterId, setActiveFilterId] = useState('none');
  const [showStickerDrawer, setShowStickerDrawer] = useState(false);
  const [filterCategory, setFilterCategory] = useState('all');
  const [showInteractiveStickers, setShowInteractiveStickers] = useState(false);
  const rawCameraStreamRef = useRef(null);
  const filterManagerRef = useRef(null);

  const displayedFilters = useMemo(() => {
    if (filterCategory === 'all') return CALL_FILTERS;
    return CALL_FILTERS.filter(f => f.category === 'all' || f.category === filterCategory);
  }, [filterCategory]);

  useEffect(() => {
    if (isOpen) {
      preloadFaceFilterAi();
    }
    return () => {
      if (filterManagerRef.current) {
        filterManagerRef.current.destroy();
        filterManagerRef.current = null;
      }
    };
  }, [isOpen]);

  const videoRef = useRef(null);
  const viewerVideoRef = useRef(null);
  const chatBottomRef = useRef(null);
  const wsRef = useRef(null);
  const viewerPcRef = useRef(null);
  const streamerPcsRef = useRef({});
  const localStreamRef = useRef(null);
  const ownedBroadcastStreamRef = useRef(null);
  const videoOffRef = useRef(isVideoOff);
  videoOffRef.current = isVideoOff;
  const cameraTogglePendingRef = useRef(false);
  const micTogglePendingRef = useRef(false);
  const cameraRequestGenerationRef = useRef(0);
  const viewerPendingCandidatesRef = useRef([]);
  const streamerPendingCandidatesRef = useRef({});
  const lastRequestTimeRef = useRef(0);
  const lastOfferTimeRef = useRef({});

  // Đồng bộ initialStream nhận từ CreateLiveStreamModal hoặc global broadcast
  useEffect(() => {
    if (initialStream) {
      rawCameraStreamRef.current = initialStream;
      localStreamRef.current = initialStream;
      setLocalStream(initialStream);
      const videoTracks = initialStream.getVideoTracks();
      if (effectiveMode === 'broadcast' && isLiveCameraOffRemembered()) {
        videoTracks.forEach((track) => { track.enabled = false; });
      }
      const audioTracks = initialStream.getAudioTracks();
      if (effectiveMode === 'broadcast' && isLiveMicOffRemembered()) {
        audioTracks.forEach((track) => { track.enabled = false; });
      }
      setHasCamera(videoTracks.length > 0);
      setHasMic(audioTracks.length > 0);
      if (effectiveMode === 'broadcast') {
        setIsVideoOff(!videoTracks.some((track) => track.enabled && track.readyState !== 'ended'));
        setIsMuted(!audioTracks.some((track) => track.enabled && track.readyState !== 'ended'));
      }
      setCameraError(null);
      if (effectiveMode === 'view') {
        setRemoteStream(initialStream);
        setStreamLoading(false);
      }
    } else if (effectiveMode === 'view') {
      if (window.__wings_active_broadcast_stream && window.__wings_active_broadcast_stream.active) {
        setRemoteStream(window.__wings_active_broadcast_stream);
        setStreamLoading(false);
      }
    }
  }, [initialStream, effectiveMode]);

  // Lưu trữ stream vào biến window và localStreamRef để đồng bộ tốc độ cao tức thì
  useEffect(() => {
    localStreamRef.current = localStream;
    if (localStream && effectiveMode === 'broadcast') {
      window.__wings_active_broadcast_stream = localStream;
    }
  }, [localStream, effectiveMode]);

  // Dọn dẹp triệt để luồng video của người xem để giải phóng và không bị đóng băng hình ảnh cuối
  const stopRemoteStream = useCallback(() => {
    if (viewerVideoRef.current) {
      try {
        viewerVideoRef.current.pause();
        viewerVideoRef.current.srcObject = null;
      } catch (e) {}
    }
    if (viewerPcRef.current) {
      try {
        viewerPcRef.current.close();
      } catch (e) {}
      viewerPcRef.current = null;
    }
    setRemoteStream(null);
    setStreamLoading(false);
  }, []);

  // Xử lý khi buổi livestream kết thúc
  const handleStreamEnded = useCallback((info = {}) => {
    setIsStreamEnded(true);
    setStreamEndedInfo((prev) => ({
      ...prev,
      message: info.message || 'Buổi phát trực tiếp đã kết thúc',
      endedAt: info.ended_at || new Date().toISOString(),
      streamerName: info.streamer_name || session?.streamer_name || 'Streamer'
    }));
    stopRemoteStream();
  }, [session?.streamer_name, stopRemoteStream]);

  useEffect(() => {
    if (!isOpen) return;
    setIsStreamEnded(session?.status === 'ENDED' || Boolean(session?.ended_at));
    setIsTerminated(session?.status === 'TERMINATED_FOR_VIOLATION');
    setTerminationReason(session?.termination_reason || '');
    setStreamEndedInfo({
      message: session?.status === 'ENDED' ? 'Buổi phát trực tiếp đã kết thúc' : '',
      endedAt: session?.ended_at || null,
      streamerName: session?.streamer_name || 'Người phát sóng'
    });
    setFloatingReactions([]);
    setShowInteractiveStickers(false);
    setShowStickerDrawer(false);
    setNudgeAlert(null);
    setComments([]);
    setInputComment('');
    setViewerCount(session?.viewer_count || 1);
  }, [isOpen, session?.id]);

  // Đồng bộ trạng thái kết thúc hoặc vi phạm từ props session
  useEffect(() => {
    if (session?.status === 'ENDED' || Boolean(session?.ended_at)) {
      handleStreamEnded({
        message: 'Buổi phát trực tiếp đã kết thúc',
        ended_at: session?.ended_at,
        streamer_name: session?.streamer_name
      });
    }
    if (session?.status === 'TERMINATED_FOR_VIOLATION') {
      setIsTerminated(true);
      setTerminationReason(session?.termination_reason || 'Nội dung vi phạm nghiêm trọng quy chuẩn phòng chống bạo lực mạng.');
      stopRemoteStream();
    }
  }, [session?.status, session?.ended_at, session?.streamer_name, session?.termination_reason, handleStreamEnded, stopRemoteStream]);

  // Cơ chế Polling Fallback (3 giây một lần) dành cho người xem để phát hiện tức thì khi streamer đã tắt live
  useEffect(() => {
    if (!isOpen || effectiveMode !== 'view' || !session?.id || isStreamEnded || isTerminated) return;

    let isMounted = true;
    const pollInterval = setInterval(async () => {
      try {
        const detail = await livestreamService.getStreamDetail(session.id);
        if (!isMounted) return;
        if (detail.status === 'ENDED' || detail.ended_at) {
          handleStreamEnded({
            message: `Buổi phát trực tiếp của ${detail.streamer_name || session?.streamer_name || 'Streamer'} đã kết thúc.`,
            ended_at: detail.ended_at,
            streamer_name: detail.streamer_name
          });
        } else if (detail.status === 'TERMINATED_FOR_VIOLATION') {
          setIsTerminated(true);
          setTerminationReason(detail.termination_reason || 'Nội dung vi phạm nghiêm trọng quy chuẩn phòng chống bạo lực mạng.');
          stopRemoteStream();
        }
      } catch (err) {
        if (err.message && (err.message.includes('404') || err.message.includes('Không tìm thấy'))) {
          if (isMounted) {
            handleStreamEnded({
              message: 'Buổi phát trực tiếp đã kết thúc hoặc không còn tồn tại.'
            });
          }
        }
      }
    }, 3000);

    return () => {
      isMounted = false;
      clearInterval(pollInterval);
    };
  }, [isOpen, effectiveMode, session?.id, isStreamEnded, isTerminated, session?.streamer_name, handleStreamEnded, stopRemoteStream]);

  // Nạp danh sách bình luận THẬT từ CSDL PostgreSQL/SQLite khi mở phòng
  useEffect(() => {
    if (!isOpen || !session?.id) return;
    livestreamService.getComments(session.id)
      .then((data) => {
        if (Array.isArray(data)) {
          setComments(data);
        }
      })
      .catch((err) => {
        console.error('Lỗi khi nạp bình luận từ CSDL:', err);
      });
  }, [isOpen, session?.id]);

  // Khởi động Camera/Mic nếu là người phát và chưa có stream sẵn (chuẩn HD 540p 30fps siêu mượt, không lag)
  useEffect(() => {
    if (!isOpen || effectiveMode !== 'broadcast' || localStream || initialStream) return;

    let isMounted = true;
    const acquireMedia = async () => {
      const cameraOff = isLiveCameraOffRemembered();
      const micOff = isLiveMicOffRemembered();
      setIsVideoOff(cameraOff);
      setIsMuted(micOff);
      if (cameraOff) {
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
        ownedBroadcastStreamRef.current = stream;
        rawCameraStreamRef.current = stream;
        localStreamRef.current = stream;
        setLocalStream(stream);
        setHasCamera(false);
        setHasMic(stream.getAudioTracks().length > 0);
        setIsMuted(stream.getAudioTracks().length === 0);
        setCameraError(null);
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
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        if (isMounted) {
          ownedBroadcastStreamRef.current = stream;
          rawCameraStreamRef.current = stream;
          localStreamRef.current = stream;
          setLocalStream(stream);
          setHasCamera(true);
          setHasMic(!micOff && stream.getAudioTracks().length > 0);
          setIsMuted(micOff || stream.getAudioTracks().length === 0);
          setCameraError(null);
        }
      } catch (err1) {
        if (!isMounted) return;
        console.warn('Lỗi lấy cả camera và mic, thử lấy chỉ video:', err1);
        try {
          const videoOnly = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: 960, max: 1280 },
              height: { ideal: 540, max: 720 },
              frameRate: { ideal: 30, max: 30 },
              facingMode: 'user'
            },
            audio: false
          });
          if (!isMounted) {
            videoOnly.getTracks().forEach((track) => track.stop());
            return;
          }
          if (isMounted) {
            ownedBroadcastStreamRef.current = videoOnly;
            rawCameraStreamRef.current = videoOnly;
            localStreamRef.current = videoOnly;
            setLocalStream(videoOnly);
            setHasCamera(true);
            setHasMic(false);
            setIsMuted(true);
            setCameraError(null);
          }
        } catch (err2) {
          console.warn('Sử dụng luồng phát sóng ảo dự phòng (HTTP hoặc thiết bị chưa có webcam):', err2);
          if (isMounted) {
            try {
              const synthetic = createSyntheticBroadcastStream(session?.title || 'Phòng phát trực tiếp');
              ownedBroadcastStreamRef.current = synthetic;
              rawCameraStreamRef.current = synthetic;
              localStreamRef.current = synthetic;
              setLocalStream(synthetic);
              setHasCamera(true);
              setHasMic(false);
              setIsMuted(true);
              setCameraError(null);
            } catch {
              setHasCamera(false);
              setCameraError('Chưa phát hiện Camera hoặc quyền truy cập bị chặn trên trình duyệt.');
            }
          }
        }
      }
    };

    acquireMedia();

    return () => {
      isMounted = false;
    };
  }, [isOpen, effectiveMode, localStream, initialStream]);

  // Gắn lại video sau khi bật camera, kể cả khi MediaStream vẫn giữ nguyên đối tượng.
  useEffect(() => {
    const video = videoRef.current;
    if (video && localStream && !isVideoOff) {
      const resumePlayback = () => {
        video.play()?.catch((err) => {
          if (err.name !== 'AbortError') console.warn('Autoplay video stream:', err);
        });
      };
      video.addEventListener('loadedmetadata', resumePlayback);
      video.srcObject = null;
      video.srcObject = localStream;
      resumePlayback();
      return () => video.removeEventListener('loadedmetadata', resumePlayback);
    }
  }, [localStream, isVideoOff, isOpen, isStreamEnded, isTerminated]);

  // Gắn luồng video nhận được vào video element của người xem
  useEffect(() => {
    if (viewerVideoRef.current && remoteStream) {
      if (viewerVideoRef.current.srcObject !== remoteStream) {
        viewerVideoRef.current.srcObject = remoteStream;
      }
      viewerVideoRef.current.play().catch((err) => {
        console.warn('Autoplay viewer video stream:', err);
      });
    }
  }, [remoteStream]);

  // Listener khi video viewer nhận được metadata để play tức thì
  useEffect(() => {
    const videoEl = viewerVideoRef.current;
    if (!videoEl) return;
    const handleLoaded = () => {
      videoEl.play().catch(() => {});
    };
    videoEl.addEventListener('loadedmetadata', handleLoaded);
    return () => {
      videoEl.removeEventListener('loadedmetadata', handleLoaded);
    };
  }, []);

  // Gửi tín hiệu xin luồng stream từ Streamer (chống gửi dồn dập lặp lại)
  const requestStreamFromStreamer = useCallback(() => {
    const now = Date.now();
    if (now - lastRequestTimeRef.current < 1500) return;
    lastRequestTimeRef.current = now;

    if (wsRef.current?.readyState === WebSocket.OPEN && session?.streamer_id) {
      wsRef.current.send(JSON.stringify({
        type: 'STREAM_REQUEST',
        target_user_id: String(session.streamer_id)
      }));
    }
  }, [session?.streamer_id]);

  // Streamer tạo Offer cho Viewer với cấu hình bundlePolicy max-bundle & giới hạn bitrate mượt mà
  const handleStreamRequest = useCallback(async (viewerId) => {
    const currentStream = localStreamRef.current;
    if (!currentStream) return;
    try {
      const vId = String(viewerId);
      const now = Date.now();
      if (lastOfferTimeRef.current[vId] && (now - lastOfferTimeRef.current[vId] < 1500)) {
        return;
      }
      lastOfferTimeRef.current[vId] = now;

      if (streamerPcsRef.current[vId]) {
        try { streamerPcsRef.current[vId].close(); } catch (e) {}
      }

      const pc = new RTCPeerConnection({
        iceServers: DEFAULT_ICE_SERVERS,
        bundlePolicy: 'max-bundle',
        rtcpMuxPolicy: 'require'
      });
      streamerPcsRef.current[vId] = pc;
      streamerPendingCandidatesRef.current[vId] = [];

      currentStream.getTracks().forEach((track) => {
        const sender = pc.addTrack(track, currentStream);
        if (track.kind === 'video') {
          try {
            const params = sender.getParameters();
            if (!params.encodings || params.encodings.length === 0) {
              params.encodings = [{}];
            }
            params.encodings[0].maxBitrate = 1500000;
            params.encodings[0].maxFramerate = 30;
            params.encodings[0].priority = 'high';
            params.encodings[0].networkPriority = 'high';
            sender.setParameters(params);
          } catch (e) {}
        }
      });

      if (!currentStream.getAudioTracks().length && pc.addTransceiver) {
        pc.addTransceiver('audio', { direction: 'sendonly' });
      }
      if (!currentStream.getVideoTracks().length && pc.addTransceiver) {
        pc.addTransceiver('video', { direction: 'sendonly' });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({
            type: 'STREAM_ICE_CANDIDATE',
            candidate: event.candidate,
            target_user_id: vId
          }));
        }
      };

      const offer = await pc.createOffer({
        offerToReceiveAudio: false,
        offerToReceiveVideo: false
      });

      // Tối ưu hóa SDP: giới hạn bitrate 1.5 Mbps và đặt frame audio Opus 10ms
      let sdp = offer.sdp || '';
      sdp = sdp.replace(/m=video ([0-9]+) ([A-Z/]+) ([0-9 ]+)/g, (match) => {
        return `${match}\r\nb=AS:1500\r\nb=TIAS:1500000`;
      });
      sdp = sdp.replace(/useinbandfec=1/g, 'useinbandfec=1;minptime=10');

      await pc.setLocalDescription(new RTCSessionDescription({ type: offer.type, sdp }));

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'STREAM_OFFER',
          offer: { type: offer.type, sdp },
          isVideoOff: videoOffRef.current,
          target_user_id: vId
        }));
      }
    } catch (err) {
      console.warn('Lỗi tạo STREAM_OFFER:', err);
    }
  }, []);

  // Viewer xử lý Offer nhận được từ Streamer với hàng đợi ICE Candidate và playoutDelayHint = 0
  const handleReceiveOffer = useCallback(async (offer, streamerId) => {
    try {
      if (viewerPcRef.current) {
        try { viewerPcRef.current.close(); } catch (e) {}
      }

      const pc = new RTCPeerConnection({
        iceServers: DEFAULT_ICE_SERVERS,
        bundlePolicy: 'max-bundle',
        rtcpMuxPolicy: 'require'
      });
      viewerPcRef.current = pc;
      viewerPendingCandidatesRef.current = [];

      // Dùng 1 MediaStream duy nhất gom cả Audio + Video, gán ngay vào thẻ video
      const inboundStream = new MediaStream();

      pc.ontrack = (event) => {
        // Cực kỳ quan trọng: Ép Chromium bỏ jitter buffer trễ (playoutDelayHint = 0) để video mượt và thời gian thực
        if (event.receiver) {
          try {
            if ('playoutDelayHint' in event.receiver) event.receiver.playoutDelayHint = 0;
            if ('jitterBufferTarget' in event.receiver) event.receiver.jitterBufferTarget = 0;
          } catch (e) {}
        }

        if (event.track) {
          inboundStream.addTrack(event.track);
          event.track.onended = () => {
            if (session?.id) {
              livestreamService.getStreamDetail(session.id)
                .then((d) => {
                  if (d.status === 'ENDED' || d.ended_at) {
                    handleStreamEnded({
                      message: `Buổi phát trực tiếp của ${d.streamer_name || session?.streamer_name || 'Streamer'} đã kết thúc.`,
                      ended_at: d.ended_at,
                      streamer_name: d.streamer_name
                    });
                  }
                })
                .catch(() => {});
            }
          };
        }

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
            if (session?.id) {
              livestreamService.getStreamDetail(session.id)
                .then((d) => {
                  if (d.status === 'ENDED' || d.ended_at) {
                    handleStreamEnded({
                      message: `Buổi phát trực tiếp của ${d.streamer_name || session?.streamer_name || 'Streamer'} đã kết thúc.`,
                      ended_at: d.ended_at,
                      streamer_name: d.streamer_name
                    });
                  }
                })
                .catch(() => {});
            }
          }
        };

        if (viewerVideoRef.current) {
          if (viewerVideoRef.current.srcObject !== inboundStream) {
            viewerVideoRef.current.srcObject = inboundStream;
          }
          viewerVideoRef.current.play().catch(() => {});
        }
        setRemoteStream(inboundStream);
        setStreamLoading(false);
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({
            type: 'STREAM_ICE_CANDIDATE',
            candidate: event.candidate,
            target_user_id: String(streamerId)
          }));
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(offer));

      // Xả toàn bộ ICE candidate đã đến trước khi setRemoteDescription hoàn tất
      while (viewerPendingCandidatesRef.current.length > 0) {
        const cand = viewerPendingCandidatesRef.current.shift();
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch (e) {}
      }

      const answer = await pc.createAnswer();
      let sdp = answer.sdp || '';
      sdp = sdp.replace(/m=video ([0-9]+) ([A-Z/]+) ([0-9 ]+)/g, (match) => {
        return `${match}\r\nb=AS:1500\r\nb=TIAS:1500000`;
      });
      await pc.setLocalDescription(new RTCSessionDescription({ type: answer.type, sdp }));

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'STREAM_ANSWER',
          answer: { type: answer.type, sdp },
          target_user_id: String(streamerId)
        }));
      }
    } catch (err) {
      console.warn('Lỗi xử lý STREAM_OFFER tại viewer:', err);
    }
  }, []);

  // Streamer xử lý Answer từ Viewer và xả ICE candidate hàng đợi
  const handleReceiveAnswer = useCallback(async (viewerId, answer) => {
    const vId = String(viewerId);
    const pc = streamerPcsRef.current[vId];
    if (pc && answer) {
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        const pending = streamerPendingCandidatesRef.current[vId] || [];
        while (pending.length > 0) {
          const cand = pending.shift();
          try {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          } catch (e) {}
        }
      } catch (err) {
        console.warn('Lỗi setRemoteDescription answer:', err);
      }
    }
  }, []);

  // Cả hai bên xử lý ICE Candidate có cơ chế xếp hàng đợi an toàn
  const handleReceiveIceCandidate = useCallback(async (fromUserId, candidate) => {
    if (!candidate) return;
    try {
      if (effectiveMode === 'broadcast') {
        const vId = String(fromUserId);
        const pc = streamerPcsRef.current[vId];
        if (pc) {
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } else {
            if (!streamerPendingCandidatesRef.current[vId]) {
              streamerPendingCandidatesRef.current[vId] = [];
            }
            streamerPendingCandidatesRef.current[vId].push(candidate);
          }
        }
      } else {
        const pc = viewerPcRef.current;
        if (pc) {
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } else {
            viewerPendingCandidatesRef.current.push(candidate);
          }
        }
      }
    } catch (err) {
      console.warn('Lỗi addIceCandidate:', err);
    }
  }, [effectiveMode]);

  // Kết nối WebSocket Realtime cho phòng Live (duy trì kết nối ổn định không bị reset)
  useEffect(() => {
    if (!isOpen || !session?.id || !currentUser?.id) return;

    const configured = import.meta.env.VITE_FASTAPI_URL || import.meta.env.VITE_API_URL;
    const wsBase = configured
      ? configured.replace(/^http/, 'ws')
      : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
    const wsUrl = `${wsBase}/api/v1/livestreams/ws/${session.id}/${currentUser.id}`;

    let isSubscribed = true;

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!isSubscribed) return;
        if (effectiveMode === 'view') {
          setTimeout(requestStreamFromStreamer, 200);
        }
      };

      ws.onmessage = (event) => {
        if (!isSubscribed) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'ROOM_STATUS') {
            setViewerCount(data.viewer_count || 1);
            if (Array.isArray(data.active_user_ids) && session?.streamer_id) {
              const isOnline = data.active_user_ids.some(
                (uid) => String(uid) === String(session.streamer_id)
              );
              setStreamerOnline(isOnline);
              if (!isOnline && effectiveMode === 'view' && session?.id) {
                livestreamService.getStreamDetail(session.id)
                  .then((d) => {
                    if (d.status === 'ENDED' || d.ended_at) {
                      handleStreamEnded({
                        message: `Buổi phát trực tiếp của ${d.streamer_name || session?.streamer_name || 'Streamer'} đã kết thúc.`,
                        ended_at: d.ended_at,
                        streamer_name: d.streamer_name
                      });
                    }
                  })
                  .catch(() => {});
              }
            }
            if (effectiveMode === 'view' && !remoteStream && !isStreamEnded) {
              requestStreamFromStreamer();
            }
          } else if (data.type === 'STREAM_REQUEST') {
            if (effectiveMode === 'broadcast') {
              handleStreamRequest(data.from_user_id);
            }
          } else if (data.type === 'STREAM_OFFER') {
            if (effectiveMode === 'view') {
              if (data.isVideoOff !== undefined) setStreamerIsVideoOff(data.isVideoOff);
              handleReceiveOffer(data.offer, data.from_user_id || session?.streamer_id);
            }
          } else if (data.type === 'STREAM_ANSWER') {
            if (effectiveMode === 'broadcast') {
              handleReceiveAnswer(data.from_user_id, data.answer);
            }
          } else if (data.type === 'STREAM_ICE_CANDIDATE') {
            handleReceiveIceCandidate(data.from_user_id, data.candidate);
          } else if (data.type === 'STREAMER_STATUS') {
            if (data.isVideoOff !== undefined) setStreamerIsVideoOff(data.isVideoOff);
          } else if (data.type === 'STREAM_ENDED') {
            handleStreamEnded({
              message: data.message || `Buổi phát trực tiếp của ${data.streamer_name || session?.streamer_name || 'Streamer'} đã kết thúc.`,
              ended_at: data.ended_at,
              streamer_name: data.streamer_name || session?.streamer_name
            });
          } else if (data.type === 'STREAMER_DISCONNECTED') {
            if (effectiveMode === 'view' && session?.id) {
              livestreamService.getStreamDetail(session.id)
                .then((d) => {
                  if (d.status === 'ENDED' || d.ended_at) {
                    handleStreamEnded({
                      message: `Buổi phát trực tiếp của ${d.streamer_name || session?.streamer_name || 'Streamer'} đã kết thúc.`,
                      ended_at: d.ended_at,
                      streamer_name: d.streamer_name
                    });
                  }
                })
                .catch(() => {});
            }
          } else if (data.type === 'NEW_LIVE_COMMENT') {
            setComments((prev) => [...prev, data]);
          } else if (data.type === 'CHAT_MODERATION_ALERT') {
            setNudgeAlert({
              message: data.message || 'Bình luận chứa ngôn từ không phù hợp đã bị ẩn.',
              label: data.label || null
            });
            clearTimeout(nudgeTimerRef.current);
            nudgeTimerRef.current = setTimeout(() => setNudgeAlert(null), 5000);
          } else if (data.type === 'FLOATING_REACTION') {
            if (String(data.user_id) !== String(currentUser?.id)) triggerFloatingReaction(data.reaction || '❤️');
          } else if (data.type === 'STREAM_TERMINATED') {
            setIsTerminated(true);
            setTerminationReason(data.reason || 'Vi phạm tiêu chuẩn cộng đồng');
            stopRemoteStream();
          }
        } catch (e) {
          console.error('Lỗi phân tích tin nhắn WebSocket:', e);
        }
      };

      ws.onerror = () => {};
    } catch (e) {
      console.warn('Không thể kết nối websocket live:', e);
    }

    return () => {
      isSubscribed = false;
      if (viewerPcRef.current) {
        try { viewerPcRef.current.close(); } catch (e) {}
        viewerPcRef.current = null;
      }
      Object.values(streamerPcsRef.current).forEach((pc) => {
        try { pc.close(); } catch (e) {}
      });
      streamerPcsRef.current = {};
      viewerPendingCandidatesRef.current = [];
      streamerPendingCandidatesRef.current = {};
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [isOpen, session?.id, currentUser?.id, effectiveMode, requestStreamFromStreamer, handleStreamRequest, handleReceiveOffer, handleReceiveAnswer, handleReceiveIceCandidate, handleStreamEnded, stopRemoteStream, isStreamEnded]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [comments]);

  const triggerFloatingReaction = (emoji) => {
    const createBubble = (delay = 0, scale = 1) => {
      const bubble = {
        id: ++reactionSequence.current,
        emoji,
        right: 4 + Math.random() * 86,
        size: Math.round((34 + Math.random() * 14) * scale),
        animationType: Math.floor(Math.random() * 3) + 1,
        duration: (4.5 + Math.random() * 0.8).toFixed(2)
      };
      const show = () => {
        setFloatingReactions((prev) => [...prev.slice(-45), bubble]);
        const removeTimer = setTimeout(() => {
          setFloatingReactions((prev) => prev.filter((r) => r.id !== bubble.id));
          reactionTimers.current.delete(removeTimer);
        }, 5400);
        reactionTimers.current.add(removeTimer);
      };
      if (!delay) {
        show();
      } else {
        const timer = setTimeout(() => {
          reactionTimers.current.delete(timer);
          show();
        }, delay);
        reactionTimers.current.add(timer);
      }
    };

    createBubble(0, 1.1);
    createBubble(150, 0.9);
    createBubble(300, 1);
  };

  const handleSendReaction = (emoji = '❤️') => {
    triggerFloatingReaction(emoji);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'LIVE_REACTION', reaction: emoji }));
    }
  };

  const handleSendComment = async (e) => {
    e.preventDefault();
    const content = inputComment.trim();
    if (!content) return;
    setInputComment('');

    const payload = {
      type: 'LIVE_CHAT',
      content,
      user_name: currentUser?.full_name || 'Khán giả'
    };

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    } else {
      // Gửi trực tiếp tới API REST thật để lưu CSDL và kiểm duyệt AI thật
      try {
        const savedComment = await livestreamService.postComment(session.id, content);
        if (savedComment.is_blocked) {
          setNudgeAlert({ message: 'Bình luận của bạn đã bị chặn do vi phạm tiêu chuẩn cộng đồng.', label: savedComment.moderation_label || null });
          clearTimeout(nudgeTimerRef.current);
          nudgeTimerRef.current = setTimeout(() => setNudgeAlert(null), 5000);
        } else {
          setComments((prev) => [...prev, savedComment]);
        }
      } catch (err) {
        setNudgeAlert({ message: err.message || 'Không thể gửi bình luận.', label: null });
        clearTimeout(nudgeTimerRef.current);
        nudgeTimerRef.current = setTimeout(() => setNudgeAlert(null), 5000);
      }
    }
  };

  const handleSelectFilter = async (filterId) => {
    setActiveFilterId(filterId);
    const rawStream = rawCameraStreamRef.current;
    if (!rawStream) return;

    if (filterId === 'none') {
      if (filterManagerRef.current) {
        filterManagerRef.current.setFilter('none');
      }
      const rawVideoTrack = rawStream.getVideoTracks ? rawStream.getVideoTracks()[0] : null;
      if (rawVideoTrack) {
        for (const vId in streamerPcsRef.current) {
          const pc = streamerPcsRef.current[vId];
          if (pc && pc.signalingState !== 'closed') {
            const sender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
            if (sender) {
              await sender.replaceTrack(rawVideoTrack).catch(() => {});
            }
          }
        }
      }
      localStreamRef.current = rawStream;
      setLocalStream(rawStream);
      if (videoRef.current) {
        videoRef.current.srcObject = rawStream;
      }
      return;
    }

    try {
      if (!filterManagerRef.current) {
        const mgr = new FaceFilterManager();
        await mgr.init(rawStream);
        filterManagerRef.current = mgr;
      }
      filterManagerRef.current.setFilter(filterId);
      const filteredStream = filterManagerRef.current.getFilteredStream();
      if (filteredStream) {
        let combinedStream = filteredStream;
        if (typeof MediaStream !== 'undefined') {
          combinedStream = new MediaStream();
          if (rawStream.getAudioTracks) {
            rawStream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
          }
          if (filteredStream.getVideoTracks) {
            filteredStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t));
          }
        }

        const filteredVideoTrack = filteredStream.getVideoTracks ? filteredStream.getVideoTracks()[0] : null;
        if (filteredVideoTrack) {
          for (const vId in streamerPcsRef.current) {
            const pc = streamerPcsRef.current[vId];
            if (pc && pc.signalingState !== 'closed') {
              const sender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
              if (sender) {
                await sender.replaceTrack(filteredVideoTrack).catch(() => {});
              }
            }
          }
        }
        localStreamRef.current = combinedStream;
        setLocalStream(combinedStream);
        if (videoRef.current) {
          videoRef.current.srcObject = combinedStream;
        }
      }
    } catch (err) {
      console.warn('Lỗi khi kích hoạt sticker livestream:', err);
    }
  };

  const toggleMic = async () => {
    if (!localStream || micTogglePendingRef.current) return;
    const rawStream = rawCameraStreamRef.current || localStream;
    const tracks = new Set([...localStream.getAudioTracks(), ...rawStream.getAudioTracks()]);
    const nextMuted = !isMuted;
    if (!nextMuted && ![...tracks].some((track) => track.readyState !== 'ended' && !track.muted)) {
      micTogglePendingRef.current = true;
      const generation = cameraRequestGenerationRef.current;
      try {
        const acquired = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (generation !== cameraRequestGenerationRef.current) {
          acquired.getTracks().forEach((track) => track.stop());
          return;
        }
        const track = acquired.getAudioTracks()[0];
        if (!track) {
          acquired.getTracks().forEach((item) => item.stop());
          throw new Error('Không tìm thấy micro');
        }
        tracks.forEach((old) => {
          localStream.removeTrack(old);
          if (rawStream !== localStream) rawStream.removeTrack(old);
          old.stop();
        });
        localStream.addTrack(track);
        if (rawStream !== localStream) rawStream.addTrack(track);
        for (const pc of Object.values(streamerPcsRef.current)) {
          if (pc.signalingState === 'closed') continue;
          const sender = pc.getSenders().find((item) => item.track?.kind === 'audio')
            || pc.getTransceivers?.().find((item) => item.receiver?.track?.kind === 'audio')?.sender;
          if (sender) await sender.replaceTrack(track).catch(() => {});
          else if (pc.addTrack) pc.addTrack(track, localStream);
        }
        if (generation !== cameraRequestGenerationRef.current) return;
        setHasMic(true);
      } catch {
        if (generation === cameraRequestGenerationRef.current) {
          setNudgeAlert({ message: 'Không thể bật micro. Vui lòng kiểm tra quyền truy cập micro.', label: null });
        }
        return;
      } finally {
        micTogglePendingRef.current = false;
      }
    } else {
      tracks.forEach((track) => { track.enabled = !nextMuted; });
    }
    setIsMuted(nextMuted);
    rememberLiveMicOff(nextMuted);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'STREAMER_STATUS', isMuted: nextMuted, isVideoOff }));
    }
  };

  const toggleVideo = async () => {
    if (!localStream || cameraTogglePendingRef.current) return;
    const nextOff = !isVideoOff;
    const rawStream = rawCameraStreamRef.current || localStream;
    const rawTrack = rawStream.getVideoTracks()[0];

    if (!nextOff && (!rawTrack || rawTrack.readyState === 'ended' || rawTrack.muted)) {
      cameraTogglePendingRef.current = true;
      const generation = cameraRequestGenerationRef.current;
      try {
        const camera = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 960, max: 1280 }, height: { ideal: 540, max: 720 }, frameRate: { ideal: 30, max: 30 }, facingMode: 'user' },
          audio: false
        });
        if (generation !== cameraRequestGenerationRef.current) {
          camera.getTracks().forEach((track) => track.stop());
          return;
        }
        const newTrack = camera.getVideoTracks()[0];
        if (!newTrack) throw new Error('Không tìm thấy track camera');
        filterManagerRef.current?.destroy();
        filterManagerRef.current = null;
        setActiveFilterId('none');
        const restored = new MediaStream([...rawStream.getAudioTracks(), newTrack]);
        ownedBroadcastStreamRef.current = restored;
        rawCameraStreamRef.current = restored;
        localStreamRef.current = restored;
        setLocalStream(restored);
        for (const pc of Object.values(streamerPcsRef.current)) {
          if (pc.signalingState === 'closed') continue;
          const sender = pc.getSenders().find((item) => item.track?.kind === 'video')
            || pc.getTransceivers?.().find((item) => item.receiver?.track?.kind === 'video')?.sender;
          if (sender) await sender.replaceTrack(newTrack).catch((err) => console.warn('Không thể cập nhật video WebRTC:', err));
        }
        if (generation !== cameraRequestGenerationRef.current) return;
        rawStream.getVideoTracks().forEach((track) => { if (track !== newTrack) track.stop(); });
        setCameraError(null);
        setHasCamera(true);
      } catch (err) {
        if (generation !== cameraRequestGenerationRef.current) return;
        setCameraError('Không thể bật lại camera. Vui lòng kiểm tra quyền truy cập camera.');
        setNudgeAlert({ message: 'Không thể bật lại camera. Vui lòng kiểm tra quyền truy cập camera.', label: null });
        return;
      } finally {
        if (generation === cameraRequestGenerationRef.current) cameraTogglePendingRef.current = false;
      }
    } else {
      const tracks = new Set([...rawStream.getVideoTracks(), ...localStream.getVideoTracks()]);
      tracks.forEach((track) => { track.enabled = !nextOff; });
    }

    setIsVideoOff(nextOff);
    rememberLiveCameraOff(nextOff);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'STREAMER_STATUS', isMuted, isVideoOff: nextOff }));
    }
  };

  if (!isOpen) return null;

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-black/85 animate-fadeIn ${isExpanded ? 'p-0' : 'p-3 sm:p-4'}`}>
      <div className={`relative flex w-full flex-col overflow-hidden bg-white dark:bg-slate-900 lg:flex-row ${isExpanded
        ? 'h-[100dvh]'
        : 'h-[85dvh] max-h-[760px] max-w-5xl rounded-2xl border border-slate-800 shadow-2xl'}`}>
        
        {/* KHUNG TRÁI: VIDEO STREAM CHÍNH */}
        <div className="relative min-h-0 min-w-0 flex-1 bg-black flex flex-col justify-between overflow-hidden">
          
          {/* Header Video */}
          <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-auto sm:top-4 sm:left-4 sm:right-4">
            <div className="flex min-w-0 items-center gap-2 bg-black/50 backdrop-blur-md px-2.5 py-1.5 rounded-full border border-white/10 sm:gap-3 sm:px-3.5">
              {isStreamEnded ? (
                <span id="live-stream-ended-badge" className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 text-xs font-bold uppercase tracking-wider border border-white/10">
                  <Radio className="w-3.5 h-3.5 text-slate-400" />
                  Đã kết thúc
                </span>
              ) : (
                <span id="live-stream-badge" className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-xs font-bold uppercase tracking-wider animate-pulse">
                  <Radio className="w-3.5 h-3.5" />
                  Trực tiếp
                </span>
              )}
              <span className="min-w-0 max-w-[200px] truncate text-white text-sm font-semibold">
                {session?.title || 'Phòng phát trực tiếp'}
              </span>
              <span className="flex items-center gap-1 text-slate-300 text-xs font-medium pl-2 border-l border-white/20">
                <Eye className="w-3.5 h-3.5 text-blue-400" />
                {viewerCount}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs rounded-full font-medium">
                <ShieldCheck className="w-3.5 h-3.5" />
                Kiểm duyệt AI tự động
              </div>
              <button
                type="button"
                onClick={() => setIsExpanded((expanded) => !expanded)}
                title={isExpanded ? 'Thu nhỏ' : 'Phóng to'}
                aria-label={isExpanded ? 'Thu nhỏ livestream' : 'Phóng to livestream'}
                aria-pressed={isExpanded}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/60 text-white hover:bg-black/90"
              >
                {isExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng phòng livestream"
                className="w-9 h-9 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center transition border border-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Màn hình Video / Cảnh báo ngắt sóng */}
          <div className="relative w-full h-full flex items-center justify-center bg-gradient-to-b from-slate-100 via-slate-100 to-slate-200 dark:from-slate-950 dark:via-slate-900 dark:to-black">
            {isStreamEnded ? (
              /* MÀN HÌNH THÔNG BÁO LIVESTREAM ĐÃ KẾT THÚC CHUẨN FACEBOOK / TIKTOK */
              <div id="live-ended-overlay" className="relative w-full h-full flex items-center justify-center p-6 bg-gradient-to-b from-slate-950 via-slate-900 to-black overflow-hidden animate-fadeIn">
                {/* Hiệu ứng ánh sáng hào quang ambient nền */}
                <div className="absolute w-80 h-80 rounded-full bg-rose-500/10 filter blur-3xl -top-10 -left-10 pointer-events-none" />
                <div className="absolute w-80 h-80 rounded-full bg-blue-500/10 filter blur-3xl -bottom-10 -right-10 pointer-events-none" />

                {/* Khung Card thông báo chính */}
                <div className="relative z-10 max-w-md w-full bg-slate-900/90 border border-slate-700/70 rounded-3xl p-6 sm:p-8 flex flex-col items-center text-center shadow-2xl backdrop-blur-xl">
                  
                  {/* Avatar streamer kèm huy hiệu kết thúc */}
                  <div className="relative mb-4">
                    <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full p-1 bg-gradient-to-tr from-slate-700 via-rose-500/50 to-blue-500/50 shadow-xl">
                      <img
                        src={session?.streamer_avatar || DEFAULT_AVATAR}
                        alt={session?.streamer_name || 'Streamer'}
                        className="w-full h-full rounded-full object-cover bg-slate-800"
                        onError={(e) => { e.currentTarget.src = DEFAULT_AVATAR; }}
                      />
                    </div>
                    <div className="absolute -bottom-1 -right-1 px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 shadow-md">
                      <Radio className="w-3 h-3 text-rose-400" />
                      Đã kết thúc
                    </div>
                  </div>

                  {/* Tiêu đề thông báo */}
                  <h3 className="text-xl sm:text-2xl font-black text-white mb-2 tracking-tight">
                    Buổi phát trực tiếp đã kết thúc
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 mb-5 max-w-xs leading-relaxed">
                    Cảm ơn bạn đã tham gia và theo dõi buổi phát trực tiếp của{' '}
                    <span className="text-blue-300 font-bold">{streamEndedInfo.streamerName || session?.streamer_name || 'Streamer'}</span>.
                  </p>

                  {/* Bảng thống kê tóm tắt buổi live */}
                  <div className="w-full grid grid-cols-2 gap-3 mb-6 bg-slate-800/70 border border-slate-700/50 rounded-2xl p-3.5">
                    <div className="flex flex-col items-center">
                      <span className="text-[11px] text-slate-400 flex items-center gap-1 mb-0.5">
                        <Eye className="w-3.5 h-3.5 text-blue-400" />
                        Lượt xem
                      </span>
                      <span className="text-base font-bold text-white">{viewerCount || 1}</span>
                    </div>
                    <div className="flex flex-col items-center border-l border-slate-700/60">
                      <span className="text-[11px] text-slate-400 flex items-center gap-1 mb-0.5">
                        <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                        Bình luận
                      </span>
                      <span className="text-base font-bold text-white">{comments.length}</span>
                    </div>
                  </div>

                  {/* Nút thao tác rời phòng */}
                  <button
                    type="button"
                    id="btn-leave-ended-livestream"
                    onClick={onClose}
                    className="w-full py-3 px-6 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-sm transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
                  >
                    <X className="w-4 h-4" />
                    <span>Rời phòng & Quay lại bảng tin</span>
                  </button>
                </div>
              </div>
            ) : isTerminated ? (
              <div className="flex flex-col items-center justify-center text-center p-8 bg-rose-950/80 border border-rose-500/50 rounded-2xl max-w-lg m-4 shadow-2xl backdrop-blur-lg">
                <AlertTriangle className="w-16 h-16 text-rose-500 mb-4" />
                <h3 className="text-xl font-bold text-white mb-2">PHÒNG LIVE ĐÃ BỊ CƯỠNG CHẾ DỪNG</h3>
                <p className="text-sm text-rose-200 mb-4">{terminationReason || 'Nội dung vi phạm nghiêm trọng quy chuẩn phòng chống bạo lực mạng.'}</p>
                <button
                  onClick={onClose}
                  className="px-6 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-semibold transition"
                >
                  Rời phòng
                </button>
              </div>
            ) : effectiveMode === 'broadcast' && localStream ? (
              <div className="relative w-full h-full flex items-center justify-center bg-black overflow-hidden">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover transform -scale-x-100 transition-opacity duration-300 ${isVideoOff ? 'opacity-0' : 'opacity-100'}`}
                />
                
                {/* Khi streamer tạm tắt camera */}
                {isVideoOff && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-slate-100/95 dark:bg-slate-950/90 backdrop-blur-md">
                    <div className="w-20 h-20 rounded-full bg-white border-2 border-slate-200 dark:bg-slate-800 dark:border-slate-700 flex items-center justify-center mb-3 shadow-inner">
                      <VideoOff className="w-8 h-8 text-slate-500 dark:text-rose-400" />
                    </div>
                    <p className="text-sm font-bold text-slate-800 dark:text-white mb-1">Camera đang tạm tắt</p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">Micro và âm thanh vẫn đang được phát sóng trực tiếp</p>
                  </div>
                )}

                {/* Huy hiệu hiển thị trạng thái Camera và Micro thời gian thực trên góc video */}
                <div className="absolute top-16 left-4 z-10 flex items-center gap-2">
                  <div className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 backdrop-blur-md border ${
                    !isVideoOff && hasCamera
                      ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300 shadow-xs'
                      : 'bg-rose-950/80 border-rose-500/40 text-rose-300'
                  }`}>
                    <span className={`w-2 h-2 rounded-full ${!isVideoOff && hasCamera ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`}></span>
                    {isVideoOff ? 'Camera: Tắt' : hasCamera ? 'Camera: Hoạt động' : 'Không có camera'}
                  </div>
                  <div className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 backdrop-blur-md border ${
                    !isMuted && hasMic
                      ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300 shadow-xs'
                      : 'bg-rose-950/80 border-rose-500/40 text-rose-300'
                  }`}>
                    <span className={`w-2 h-2 rounded-full ${!isMuted && hasMic ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`}></span>
                    {isMuted ? 'Mic: Đã tắt tiếng' : hasMic ? 'Mic: Hoạt động' : 'Không có mic'}
                  </div>
                </div>
              </div>
            ) : effectiveMode === 'broadcast' && cameraError ? (
              <div className="flex flex-col items-center justify-center text-center p-6 text-slate-300 max-w-md">
                <div className="w-16 h-16 rounded-full bg-rose-950/80 border-2 border-rose-500/40 flex items-center justify-center mb-3">
                  <VideoOff className="w-8 h-8 text-rose-400 animate-pulse" />
                </div>
                <h4 className="text-white text-base font-bold mb-1">Chưa thể kết nối Camera</h4>
                <p className="text-xs text-slate-400 mb-4">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setLocalStream(null);
                    setCameraError(null);
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-md shadow-blue-600/30"
                >
                  Thử kết nối lại Camera & Mic
                </button>
              </div>
            ) : effectiveMode === 'view' && remoteStream ? (
              /* KHÁN GIẢ ĐANG XEM LUỒNG VIDEO TRỰC TIẾP THẬT */
              <div className="relative w-full h-full flex items-center justify-center bg-black overflow-hidden">
                <video
                  ref={viewerVideoRef}
                  autoPlay
                  playsInline
                  muted={isViewerMuted}
                  controls={false}
                  disablePictureInPicture
                  className="w-full h-full object-cover"
                />

                {/* Khi streamer tạm tắt camera */}
                {streamerIsVideoOff && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-slate-100/95 dark:bg-slate-950/90 backdrop-blur-md">
                    <div className="w-20 h-20 rounded-full bg-white border-2 border-slate-200 dark:bg-slate-800 dark:border-slate-700 flex items-center justify-center mb-3 shadow-inner">
                      <VideoOff className="w-8 h-8 text-slate-500 dark:text-rose-400" />
                    </div>
                    <p className="text-sm font-bold text-slate-800 dark:text-white mb-1">Streamer đang tạm tắt Camera</p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">Âm thanh vẫn đang được phát sóng trực tiếp</p>
                  </div>
                )}

                {/* Bảng điều khiển âm thanh và trạng thái dành cho người xem */}
                <div className="absolute top-16 left-4 z-20 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextMuted = !isViewerMuted;
                      setIsViewerMuted(nextMuted);
                      if (viewerVideoRef.current) {
                        viewerVideoRef.current.muted = nextMuted;
                      }
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 backdrop-blur-md border transition cursor-pointer shadow-lg ${
                      isViewerMuted
                        ? 'bg-rose-950/80 border-rose-500/50 text-rose-300 hover:bg-rose-900/90'
                        : 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/90'
                    }`}
                  >
                    {isViewerMuted ? (
                      <>
                        <VolumeX className="w-4 h-4 text-rose-400 animate-pulse" />
                        <span>Chạm để bật tiếng</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-4 h-4 text-emerald-400" />
                        <span>Đang phát âm thanh</span>
                      </>
                    )}
                  </button>

                  <div className="px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 backdrop-blur-md border bg-slate-900/80 border-white/10 text-slate-200">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                    <span>Đang xem trực tiếp</span>
                  </div>
                </div>
              </div>
            ) : effectiveMode === 'view' ? (
              /* ĐANG ĐỒNG BỘ TÍN HIỆU WEBRTC HOẶC CHỜ STREAMER */
              <div className="flex flex-col items-center justify-center text-center p-8 text-slate-700 dark:text-slate-300 max-w-lg m-4">
                <div className="relative mb-5">
                  <div className="w-24 h-24 rounded-full bg-white border-2 border-slate-200 dark:bg-slate-800/90 dark:border-blue-500/40 flex items-center justify-center">
                    <Radio className="w-10 h-10 text-blue-400 animate-pulse" />
                  </div>
                  <span className="absolute -top-1 -right-1 flex h-4 w-4">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${streamerOnline ? 'bg-rose-400' : 'bg-amber-400'} opacity-75`}></span>
                    <span className={`relative inline-flex rounded-full h-4 w-4 ${streamerOnline ? 'bg-rose-600' : 'bg-amber-500'}`}></span>
                  </span>
                </div>

                <h4 className="text-slate-900 dark:text-white text-lg font-bold mb-1.5">
                  {session?.title || 'Phòng phát trực tiếp'}
                </h4>
                <p className="text-sm text-blue-700 dark:text-blue-300 font-semibold mb-2">
                  {session?.streamer_name || 'Người dùng'} đang phát sóng
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mb-5 leading-relaxed">
                  {streamerOnline
                    ? 'Đang đồng bộ tín hiệu video thời gian thực từ camera của streamer qua giao thức WebRTC độ trễ cực thấp...'
                    : `Streamer (${session?.streamer_name || 'Người dùng'}) hiện chưa vào phòng live hoặc thiết bị chưa sẵn sàng.`}
                </p>

                <button
                  type="button"
                  onClick={requestStreamFromStreamer}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-md shadow-blue-600/30 flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {streamerOnline ? 'Làm mới kết nối video' : 'Thử kết nối lại với Streamer'}
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-center p-6 text-slate-600 dark:text-slate-400">
                <div className="w-24 h-24 rounded-full bg-white border-2 border-slate-200 dark:bg-slate-800/80 dark:border-blue-500/30 flex items-center justify-center mb-4 shadow-inner">
                  <Video className="w-10 h-10 text-blue-400 animate-pulse" />
                </div>
                <h4 className="text-slate-900 dark:text-white text-lg font-bold mb-1">
                  {session?.streamer_name || 'Người dùng'} đang phát sóng
                </h4>
                <p className="text-xs text-slate-400 max-w-sm">
                  Luồng phát trực tiếp được mã hóa và giám sát bởi hệ thống phân tích ngôn từ bạo lực mạng thời gian thực.
                </p>
              </div>
            )}

            {/* Cảm xúc bay trong vùng video, giữ khu vực trò chuyện thông thoáng. */}
            <div aria-hidden="true" data-testid="live-floating-reactions" className="absolute inset-0 pointer-events-none overflow-hidden z-30">
              {floatingReactions.map((r) => (
                <div
                  key={r.id}
                  data-reaction={r.emoji}
                  style={{
                    right: `${r.right}%`,
                    fontSize: `${r.size}px`,
                    '--float-duration': `${r.duration}s`
                  }}
                  className={`live-reaction-bubble absolute select-none animate-float-sway-${r.animationType}`}
                >
                  {r.emoji}
                </div>
              ))}
            </div>

            {/* Drawer chọn Sticker & Hiệu ứng AR cho Streamer */}
            {showStickerDrawer && effectiveMode === 'broadcast' && !isStreamEnded && (
              <div className="absolute bottom-20 left-4 right-4 z-50 bg-slate-900/90 backdrop-blur-xl border border-white/10 rounded-2xl p-3 shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <span className="text-xs font-bold text-white uppercase tracking-wider">Sticker & Hiệu ứng khuôn mặt</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {[
                      { id: 'all', label: 'Tất cả' },
                      { id: 'ar', label: 'Sticker AR' },
                      { id: 'color', label: 'Màu sắc' }
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setFilterCategory(cat.id)}
                        className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium transition cursor-pointer ${
                          filterCategory === cat.id
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setShowStickerDrawer(false)}
                      className="ml-2 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2 max-h-36 overflow-y-auto pr-1">
                  {displayedFilters.map((filter) => {
                    const isActive = activeFilterId === filter.id;
                    return (
                      <button
                        key={filter.id}
                        type="button"
                        onClick={() => handleSelectFilter(filter.id)}
                        className={`flex flex-col items-center gap-1 p-2 rounded-xl border transition cursor-pointer ${
                          isActive
                            ? 'border-blue-500 bg-blue-500/20 shadow-md shadow-blue-500/30'
                            : 'border-white/5 bg-white/5 hover:bg-white/10 hover:border-white/10'
                        }`}
                      >
                        <span className="text-xl">{filter.icon}</span>
                        <span className={`text-[10px] font-medium truncate max-w-full ${
                          isActive ? 'text-blue-400 font-bold' : 'text-slate-300'
                        }`}>
                          {filter.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Thanh điều khiển dưới đáy Video */}
          <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-auto sm:bottom-4 sm:left-4 sm:right-4">
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!isStreamEnded && effectiveMode === 'broadcast' && (
                <>
                  <button
                    id="btn-toggle-mic"
                    type="button"
                    onClick={toggleMic}
                    title={isMuted ? "Bật micro" : "Tắt micro"}
                    className={`w-11 h-11 rounded-full flex items-center justify-center transition border shadow-lg cursor-pointer ${
                      isMuted
                        ? 'bg-rose-600 border-rose-500 text-white'
                        : 'bg-black/60 border-white/20 text-white hover:bg-black/80'
                    }`}
                  >
                    {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </button>

                  <button
                    id="btn-toggle-camera"
                    type="button"
                    onClick={toggleVideo}
                    title={isVideoOff ? "Bật camera" : "Tắt camera"}
                    className={`w-11 h-11 rounded-full flex items-center justify-center transition border shadow-lg cursor-pointer ${
                      isVideoOff
                        ? 'bg-rose-600 border-rose-500 text-white'
                        : 'bg-black/60 border-white/20 text-white hover:bg-black/80'
                    }`}
                  >
                    {isVideoOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                  </button>

                  <button
                    id="btn-toggle-stickers"
                    type="button"
                    onClick={() => setShowStickerDrawer((prev) => !prev)}
                    title="Hiệu ứng AR & Sticker khuôn mặt"
                    className={`w-11 h-11 rounded-full flex items-center justify-center transition border shadow-lg cursor-pointer ${
                      activeFilterId !== 'none'
                        ? 'bg-amber-500 border-amber-400 text-white shadow-amber-500/30 ring-2 ring-amber-400'
                        : 'bg-black/60 border-white/20 text-white hover:bg-black/80'
                    }`}
                  >
                    <Sparkles className="w-5 h-5 text-amber-300" />
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
            {!isStreamEnded && !isTerminated && (
              <div className="relative z-40 flex flex-row items-center gap-1 rounded-full border border-white/15 bg-black/60 p-1 backdrop-blur-md">
                {['❤️', '👏', '🔥', '🛡️'].map((emoji) => (
                  <button
                    key={emoji}
                    id={`btn-reaction-${emoji}`}
                    type="button"
                    aria-label={`Thả biểu tượng ${emoji}`}
                    onClick={() => handleSendReaction(emoji)}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-xl transition hover:scale-110 hover:bg-white/20 active:scale-95"
                  >
                    {emoji}
                  </button>
                ))}
                <div className="relative">
                  <button
                    id="btn-open-interactive-stickers"
                    type="button"
                    onClick={() => setShowInteractiveStickers((prev) => !prev)}
                    title="Gửi sticker tương tác"
                    aria-label="Gửi sticker tương tác"
                    aria-expanded={showInteractiveStickers}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/20"
                  >
                    <Smile className="h-5 w-5" />
                  </button>
                  {showInteractiveStickers && (
                    <div className="absolute right-0 bottom-full z-50 mb-2 w-56 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-lg dark:border-slate-700 dark:bg-slate-900 sm:w-64">
                        <div className="mb-1.5 flex items-center justify-between border-b border-slate-200 pb-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300">
                          <span>Sticker tương tác</span>
                          <button type="button" aria-label="Đóng sticker" onClick={() => setShowInteractiveStickers(false)} className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="grid max-h-40 grid-cols-5 gap-1 overflow-y-auto">
                          {INTERACTIVE_STICKERS.map((sticker) => (
                            <button
                              key={sticker.name}
                              type="button"
                              title={sticker.name}
                              aria-label={sticker.name}
                              onClick={() => handleSendReaction(sticker.emoji)}
                              className="flex h-9 items-center justify-center rounded-lg text-xl hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-slate-800"
                            >
                              {sticker.emoji}
                            </button>
                          ))}
                        </div>
                      </div>
                  )}
                </div>
              </div>
            )}

              {!isStreamEnded && effectiveMode === 'broadcast' && (
                <button
                  type="button"
                  id="btn-end-livestream"
                  onClick={() => {
                    if (wsRef.current?.readyState === WebSocket.OPEN) {
                      try {
                        wsRef.current.send(JSON.stringify({
                          type: 'STREAM_ENDED',
                          session_id: session?.id,
                          streamer_name: currentUser?.full_name || session?.streamer_name
                        }));
                      } catch (e) {}
                    }
                    if (onEndStream) {
                      onEndStream(session?.id);
                    }
                  }}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold rounded-full flex items-center gap-1.5 transition shadow-lg shadow-rose-600/30 cursor-pointer"
                >
                  <PhoneOff className="w-4 h-4" />
                  Kết thúc phát sóng
                </button>
              )}
            </div>
          </div>
        </div>

        {/* KHUNG PHẢI: KHUNG CHAT REALTIME CÓ KIỂM DUYỆT TỰ ĐỘNG */}
        <div className="flex h-[32%] min-h-0 w-full shrink-0 flex-col border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:h-full lg:w-96 lg:border-t-0 lg:border-l">
          
          {/* Header Chat */}
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/90">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-blue-400" />
              <span className="text-slate-900 dark:text-white text-sm font-semibold">Trò chuyện trực tiếp</span>
            </div>
            <span className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Lọc bạo lực mạng
            </span>
          </div>

          {/* Danh sách bình luận */}
          <div id="live-chat-messages-container" className="flex-1 overflow-y-auto p-4 space-y-3">
            {comments.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 text-xs">
                <Sparkles className="w-6 h-6 text-slate-600 mb-1" />
                Hãy là người đầu tiên gửi lời chào văn minh!
              </div>
            ) : (
              comments.map((c, idx) => (
                <div key={idx} className="flex items-start gap-2.5 text-xs animate-fadeIn live-comment-item">
                  <div className="w-7 h-7 rounded-full bg-slate-200 border border-slate-300 dark:bg-slate-800 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-white font-bold shrink-0">
                    {c.user_name?.charAt(0) || 'U'}
                  </div>
                  <div className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-2xl rounded-tl-none border border-slate-200 dark:border-slate-700/50">
                    <span className="font-semibold text-blue-700 dark:text-blue-300 block mb-0.5">{c.user_name}</span>
                    <p className="text-slate-700 dark:text-slate-200 break-words leading-relaxed">{c.content}</p>
                  </div>
                </div>
              ))
            )}
            <div ref={chatBottomRef} />
          </div>

          {/* Cảnh báo vi phạm (Nudge / Warning Toast) */}
          {nudgeAlert && (
            <div id="live-nudge-alert" role="alert" className="mx-3 mb-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300 text-xs flex items-start gap-2 animate-fadeIn">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1">
                <span className="leading-tight font-medium">{nudgeAlert.message}</span>
                {nudgeAlert.label && <div><span className="inline-block rounded-md border border-amber-300 px-2 py-0.5 font-semibold dark:border-amber-500/40">Nhãn vi phạm · {nudgeAlert.label}</span></div>}
              </div>
            </div>
          )}

          {/* Cảnh báo kết thúc buổi live */}
          {isStreamEnded && (
            <div id="live-ended-chat-notice" className="mx-3 mb-2 p-2.5 bg-slate-800/90 border border-slate-700/80 rounded-xl text-slate-300 text-xs flex items-center gap-2 animate-fadeIn">
              <Radio className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="leading-tight">Buổi phát trực tiếp đã kết thúc. Cảm ơn mọi người đã tương tác văn minh!</span>
            </div>
          )}

          {/* Ô nhập bình luận */}
          <form onSubmit={handleSendComment} className="p-3 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/90 flex items-center gap-2">
            <input
              id="live-chat-input"
              type="text"
              value={inputComment}
              onChange={(e) => setInputComment(e.target.value)}
              placeholder={isStreamEnded ? "Buổi phát trực tiếp đã kết thúc" : "Gửi bình luận văn minh..."}
              className="flex-1 min-w-0 bg-slate-50 border border-slate-200 text-slate-900 dark:bg-slate-800/80 dark:border-slate-700 dark:text-white rounded-full px-4 py-2 text-xs placeholder-slate-500 focus:outline-none focus:border-blue-500 transition disabled:opacity-60 disabled:cursor-not-allowed"
              disabled={isTerminated || isStreamEnded}
            />
            <button
              id="live-chat-send-btn"
              type="submit"
              disabled={!inputComment.trim() || isTerminated || isStreamEnded}
              className="w-9 h-9 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white flex items-center justify-center transition shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>

      </div>
    </div>
  );
}
