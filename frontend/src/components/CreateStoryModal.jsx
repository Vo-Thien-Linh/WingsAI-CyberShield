import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  X, Image as ImageIcon, Type, Sparkles, AlertCircle, 
  Globe, Users, Lock, Loader2, ArrowLeft,
  RotateCw, Settings, Clock, ChevronDown, Check, Smile, Minus, Plus,
  FileText, Move, RotateCcw, Music, Volume2, VolumeX, Play, Pause, Disc, Search,
  Sliders, Eye, EyeOff, Tag, ListMusic, Heart,
  MapPin, AtSign, MessageCircle, BarChart2, Edit3, Send, Navigation
} from 'lucide-react';
import { createStoryApi, uploadStoryMedia } from '../api/client';
import { DEFAULT_AVATAR } from '../constants/defaults';
import { STORY_MUSIC_LIBRARY } from '../constants/storyMusicList';
import { searchMusic, getTrendingMusic, MUSIC_CATEGORIES } from '../services/musicService';
import { STORY_STICKERS, STICKER_CATEGORIES, generateSampleLyrics } from '../constants/storyStickers';
import { friendService } from '../services/friendService';
import { messageService } from '../services/messageService';

// Danh sách phông nền chuyển sắc & đơn sắc phong cách Facebook Story
const GRADIENT_PRESETS = [
  { id: 'fb-blue', label: 'Xanh Facebook', style: { background: 'linear-gradient(135deg, #0064e0 0%, #00b4d8 100%)' } },
  { id: 'purple-pink', label: 'Tím hồng', style: { background: 'linear-gradient(135deg, #8a2387 0%, #e94057 50%, #f27121 100%)' } },
  { id: 'sunset', label: 'Cam hoàng hôn', style: { background: 'linear-gradient(135deg, #f12711 0%, #f5af19 100%)' } },
  { id: 'crimson', label: 'Đỏ tươi', style: { background: 'linear-gradient(135deg, #f857a6 0%, #ff5858 100%)' } },
  { id: 'deep-blue', label: 'Xanh thẳm', style: { background: 'linear-gradient(135deg, #1e3c72 0%, #2a5298 100%)' } },
  { id: 'solid-dark', label: 'Đen tuyền', style: { background: '#18191a' } },
  { id: 'cosmic', label: 'Tím vũ trụ', style: { background: 'linear-gradient(135deg, #7f00ff 0%, #e100ff 100%)' } },
  { id: 'sunset-glow', label: 'Lửa hồng', style: { background: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)' } },
  { id: 'ruby', label: 'Đỏ ruby', style: { background: 'linear-gradient(135deg, #ed213a 0%, #93291e 100%)' } },
  { id: 'pastel', label: 'Hồng pastel', style: { background: 'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)' } },
  { id: 'mint', label: 'Xanh ngọc', style: { background: 'linear-gradient(135deg, #0ba360 0%, #3cba92 100%)' } },
  { id: 'midnight', label: 'Đêm đen', style: { background: 'linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)' } },
  { id: 'dark-obsidian', label: 'Đen xám', style: { background: '#111827' } },
  { id: 'cyber', label: 'Cyber Blue', style: { background: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)' } },
  { id: 'gold', label: 'Hoàng kim', style: { background: 'linear-gradient(135deg, #f7971e 0%, #ffd200 100%)' } },
  { id: 'darkslate', label: 'Xám sang trọng', style: { background: 'linear-gradient(135deg, #232526 0%, #414345 100%)' } },
];

// Danh sách kiểu chữ đa dạng nghệ thuật phong cách Story (10 phông chữ phong phú)
const FONT_OPTIONS = [
  { id: 'clean', label: 'Gọn gàng', font: 'system-ui, -apple-system, sans-serif', sample: 'Aa Gọn gàng' },
  { id: 'simple', label: 'Đơn giản', font: '"Segoe UI", Roboto, Helvetica, Arial, sans-serif', sample: 'Aa Đơn giản' },
  { id: 'serif', label: 'Cổ điển', font: 'Georgia, Cambria, "Times New Roman", serif', sample: 'Aa Cổ điển' },
  { id: 'cursive', label: 'Viết tay mềm mại', font: '"Dancing Script", "Brush Script MT", cursive', sample: 'Aa Viết tay mềm mại' },
  { id: 'impact', label: 'Tiêu đề đậm', font: 'Impact, "Arial Black", sans-serif', sample: 'Aa TIÊU ĐỀ ĐẬM' },
  { id: 'typewriter', label: 'Máy đánh chữ', font: '"Courier New", Courier, monospace', sample: 'Aa Máy đánh chữ' },
  { id: 'elegant', label: 'Nghệ thuật & Tinh tế', font: '"Playfair Display", Georgia, serif', sample: 'Aa Nghệ thuật' },
  { id: 'cinzel', label: 'Hoàng gia La Mã', font: '"Cinzel", "Times New Roman", serif', sample: 'Aa HOÀNG GIA' },
  { id: 'neon', label: 'Neon Cyberpunk', font: '"Orbitron", "Trebuchet MS", sans-serif', sample: 'Aa NEON CYBER' },
  { id: 'caveat', label: 'Bút dạ tự nhiên', font: '"Caveat", "Comic Sans MS", cursive', sample: 'Aa Bút dạ tự nhiên' },
];

// Quyền riêng tư tin
const PRIVACY_OPTIONS = [
  { id: 'public', label: 'Công khai', desc: 'Bất kỳ ai trên WINGS đều có thể xem tin', icon: Globe },
  { id: 'friends', label: 'Bạn bè', desc: 'Chỉ bạn bè của bạn mới có thể xem tin', icon: Users },
  { id: 'private', label: 'Chỉ mình tôi', desc: 'Chỉ một mình bạn mới có thể xem tin này', icon: Lock },
];

// Bảng màu cho văn bản chèn lên ảnh
const TEXT_COLORS = [
  '#ffffff', '#000000', '#facc15', '#f87171', '#38bdf8', '#4ade80', '#c084fc', '#fb923c'
];

/**
 * Xuất & nén ảnh Story (áp dụng xoay, phóng to và tối ưu dung lượng < 400KB để tải lên nhanh trên điện thoại)
 * Lưu ý: Chữ chèn (overlayText), nhãn giờ (hasTimeSticker) và stickers được render bằng lớp DOM sắc nét trên StoryViewerModal
 */
function exportEditedImage(file, { 
  rotation = 0, 
  zoomLevel = 1, 
} = {}) {
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const isRotated90 = (rotation % 180) !== 0;

        const rawW = isRotated90 ? img.naturalHeight : img.naturalWidth;
        const rawH = isRotated90 ? img.naturalWidth : img.naturalHeight;

        // Giới hạn chiều lớn nhất 1440px để ảnh nét nhưng nhẹ, không bị lỗi mạng di động (Failed to fetch)
        const maxDim = 1440;
        const downscale = Math.min(1, maxDim / Math.max(rawW || 1, rawH || 1));
        const canvasWidth = Math.max(360, Math.round(rawW * downscale));
        const canvasHeight = Math.max(360, Math.round(rawH * downscale));

        canvas.width = canvasWidth;
        canvas.height = canvasHeight;

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);

        ctx.save();
        ctx.translate(canvasWidth / 2, canvasHeight / 2);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.scale(zoomLevel, zoomLevel);

        const drawW = img.naturalWidth * downscale;
        const drawH = img.naturalHeight * downscale;
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();

        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (blob) {
              const safeName = (file.name || 'story.jpg').replace(/\.[^.]+$/, '') + '.jpg';
              const editedFile = new File([blob], safeName, {
                type: 'image/jpeg',
              });
              resolve(editedFile);
            } else {
              resolve(file);
            }
          },
          'image/jpeg',
          0.86
        );
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        console.warn('Lỗi xuất canvas ảnh story:', err);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export default function CreateStoryModal({ currentUser, isOpen, onClose, onStoryCreated }) {
  const [mode, setMode] = useState(null); // 'text' | 'media' | null
  const [mobileExpandPreview, setMobileExpandPreview] = useState(false);
  const [textContent, setTextContent] = useState('');
  const [privacy, setPrivacy] = useState('public');
  const [showPrivacyMenu, setShowPrivacyMenu] = useState(false);
  const [isAiGenerated, setIsAiGenerated] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [nudgeData, setNudgeData] = useState(null);

  // Cấu hình Tin văn bản
  const [selectedGradient, setSelectedGradient] = useState(GRADIENT_PRESETS[0]);
  const [selectedFont, setSelectedFont] = useState(FONT_OPTIONS[0]);
  const [isFontDropdownOpen, setIsFontDropdownOpen] = useState(false);

  // Cấu hình Tin hình ảnh / Video
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaPreview, setMediaPreview] = useState(null);
  const [mediaType, setMediaType] = useState('image'); // 'image' | 'video'
  const [videoMetadata, setVideoMetadata] = useState({ durationSeconds: null, width: null, height: null });
  const [zoomLevel, setZoomLevel] = useState(1); // 0.5 -> 2.5
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [hasTimeSticker, setHasTimeSticker] = useState(false);
  const [currentTimeText, setCurrentTimeText] = useState('');
  const [overlayText, setOverlayText] = useState('');
  const [isAddingText, setIsAddingText] = useState(false);
  const [overlayColor, setOverlayColor] = useState('#ffffff');
  const [overlayFont, setOverlayFont] = useState(FONT_OPTIONS[0]);
  const [isOverlayFontDropdownOpen, setIsOverlayFontDropdownOpen] = useState(false);
  const [altText, setAltText] = useState('');
  const [isAddingAltText, setIsAddingAltText] = useState(false);

  // Vị trí kéo thả (Tọa độ phần trăm 0% -> 100%) & Kích cỡ chữ / nhãn (0.3x -> 5.0x)
  const [timePos, setTimePos] = useState({ x: 50, y: 16 });
  const [timeScale, setTimeScale] = useState(1);
  const [textPos, setTextPos] = useState({ x: 50, y: 50 });
  const [textScale, setTextScale] = useState(1);
  const [isResizing, setIsResizing] = useState(false);

  // Cấu hình Âm nhạc Story (Music Soundtrack)
  const [selectedMusic, setSelectedMusic] = useState(null);
  const [showMusicPicker, setShowMusicPicker] = useState(false);
  const [musicSearchQuery, setMusicSearchQuery] = useState('');
  const [musicList, setMusicList] = useState(STORY_MUSIC_LIBRARY);
  const [selectedMusicCategory, setSelectedMusicCategory] = useState('all');
  const [isLoadingMusic, setIsLoadingMusic] = useState(false);
  const [previewingSongId, setPreviewingSongId] = useState(null);
  const [musicPos, setMusicPos] = useState({ x: 50, y: 84 });
  const previewAudioRef = useRef(null);

  // 1. Tùy chọn Ẩn/Hiện icon âm nhạc, Kiểu hiển thị (Badge, Lyrics, Album Card, Hidden) & Thời gian phát
  const [musicShowSticker, setMusicShowSticker] = useState(true);
  const [musicDisplayMode, setMusicDisplayMode] = useState('badge'); // 'badge' | 'lyrics' | 'card' | 'hidden'
  const [musicDuration, setMusicDuration] = useState(15); // 15 hoặc 30 giây
  const [musicStartTime, setMusicStartTime] = useState(0); // Giây bắt đầu (0 - 15)
  const [musicLyrics, setMusicLyrics] = useState([]); // Danh sách câu hát
  const [musicScale, setMusicScale] = useState(1); // Tùy chỉnh kích thước nhãn dán nhạc (0.5x -> 2.5x)

  // 2. Bộ sưu tập Stickers & Icons cho Story
  const [stickers, setStickers] = useState([]); // [{ id, type, widgetType, content, text, question, prompt, optionA, optionB, emoji, timeText, bg, x, y, scale }]
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [selectedStickerCategory, setSelectedStickerCategory] = useState('widgets');
  const [stickerSearchQuery, setStickerSearchQuery] = useState('');
  const [activeStickerId, setActiveStickerId] = useState(null);

  // Gắn thẻ bạn bè (@ Mention Picker)
  const [showMentionPicker, setShowMentionPicker] = useState(false);
  const [friendsList, setFriendsList] = useState([]);
  const [isLoadingFriends, setIsLoadingFriends] = useState(false);
  const [mentionSearchQuery, setMentionSearchQuery] = useState('');

  // Định vị vị trí hiện tại (GPS) & Địa điểm tùy chỉnh
  const [isLocating, setIsLocating] = useState(false);
  const [customLocationText, setCustomLocationText] = useState('');

  // Tải danh sách bạn bè khi mở popup gắn thẻ
  useEffect(() => {
    if (showMentionPicker) {
      setIsLoadingFriends(true);
      friendService.getFriendsList()
        .then((res) => {
          setFriendsList(Array.isArray(res) ? res : res?.friends || res?.data || []);
        })
        .catch(() => setFriendsList([]))
        .finally(() => setIsLoadingFriends(false));
    }
  }, [showMentionPicker]);

  // Tải danh sách nhạc theo danh mục gợi ý khi mở picker hoặc chuyển tab
  useEffect(() => {
    if (showMusicPicker && !musicSearchQuery.trim()) {
      let isMounted = true;
      setIsLoadingMusic(true);
      getTrendingMusic(selectedMusicCategory)
        .then((tracks) => {
          if (isMounted && tracks?.length > 0) setMusicList(tracks);
        })
        .catch(() => {
          if (isMounted) setMusicList(STORY_MUSIC_LIBRARY);
        })
        .finally(() => {
          if (isMounted) setIsLoadingMusic(false);
        });
      return () => { isMounted = false; };
    }
  }, [showMusicPicker, selectedMusicCategory, musicSearchQuery]);

  // Tìm kiếm bài hát động (debounce 350ms) từ iTunes Search API
  useEffect(() => {
    if (!showMusicPicker) return;
    if (!musicSearchQuery.trim()) return;

    let active = true;
    const timer = setTimeout(() => {
      setIsLoadingMusic(true);
      searchMusic(musicSearchQuery, 35)
        .then((tracks) => {
          if (active) setMusicList(Array.isArray(tracks) ? tracks : []);
        })
        .catch(() => {
          if (active) setMusicList([]);
        })
        .finally(() => {
          if (active) setIsLoadingMusic(false);
        });
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [showMusicPicker, musicSearchQuery]);

  const fileInputRef = useRef(null);
  const cardRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e) => {
        if (e.key === 'Escape' && !isSubmitting) {
          handleClose();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = prevOverflow || 'unset';
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen, isSubmitting]);

  // Cập nhật nhãn thời gian khi mở tính năng
  useEffect(() => {
    if (hasTimeSticker && !currentTimeText) {
      const now = new Date();
      setCurrentTimeText(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }
  }, [hasTimeSticker, currentTimeText]);

  if (!isOpen) return null;

  const resetState = () => {
    setMode(null);
    setTextContent('');
    setPrivacy('public');
    setShowPrivacyMenu(false);
    setIsAiGenerated(false);
    setErrorMsg('');
    setNudgeData(null);
    setSelectedGradient(GRADIENT_PRESETS[0]);
    setSelectedFont(FONT_OPTIONS[0]);
    setIsFontDropdownOpen(false);

    setMediaFile(null);
    setMediaPreview(null);
    setMediaType('image');
    setVideoMetadata({ durationSeconds: null, width: null, height: null });
    setZoomLevel(1);
    setRotation(0);
    setHasTimeSticker(false);
    setCurrentTimeText('');
    setOverlayText('');
    setIsAddingText(false);
    setOverlayColor('#ffffff');
    setOverlayFont(FONT_OPTIONS[0]);
    setIsOverlayFontDropdownOpen(false);
    setAltText('');
    setIsAddingAltText(false);
    setTimePos({ x: 50, y: 16 });
    setTimeScale(1);
    setTextPos({ x: 50, y: 50 });
    setTextScale(1);
    setIsResizing(false);

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setSelectedMusic(null);
    setShowMusicPicker(false);
    setPreviewingSongId(null);
    setMusicPos({ x: 50, y: 84 });
    setMusicShowSticker(true);
    setMusicDisplayMode('badge');
    setMusicDuration(15);
    setMusicStartTime(0);
    setMusicScale(1);
    setMusicLyrics([]);
    setStickers([]);
    setShowStickerPicker(false);
    setActiveStickerId(null);
  };

  const handleTogglePreviewMusic = (song, e) => {
    if (e) e.stopPropagation();
    if (previewingSongId === song.id) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      setPreviewingSongId(null);
    } else {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      const audio = new Audio(song.audioUrl);
      previewAudioRef.current = audio;
      audio.currentTime = musicStartTime || 0;
      audio.play().catch(() => {});
      audio.onended = () => setPreviewingSongId(null);
      setPreviewingSongId(song.id);
    }
  };

  const handleSelectSong = (song) => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPreviewingSongId(null);
    setSelectedMusic(song);
    setMusicLyrics(generateSampleLyrics(song));
    setMusicStartTime(0);
    setMusicScale(1);
    setShowMusicPicker(false);
  };

  const handleRemoveSong = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPreviewingSongId(null);
    setSelectedMusic(null);
  };

  const handleMusicStartTimeChange = (val) => {
    const num = Number(val);
    setMusicStartTime(num);
    if (previewAudioRef.current) {
      previewAudioRef.current.currentTime = num;
      previewAudioRef.current.play().catch(() => {});
    }
  };

  const handleGetLiveLocation = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Trình duyệt không hỗ trợ định vị GPS');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=14&addressdetails=1`);
          const data = await res.json();
          const city = data.address?.city || data.address?.town || data.address?.county || data.address?.suburb || 'Vị trí hiện tại';
          const newStk = {
            id: `stk-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            type: 'widget',
            widgetType: 'location',
            text: city,
            x: 50,
            y: 40,
            scale: 1,
          };
          setStickers((prev) => [...prev, newStk]);
          setActiveStickerId(newStk.id);
        } catch {
          const newStk = {
            id: `stk-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            type: 'widget',
            widgetType: 'location',
            text: '📍 Vị trí của tôi',
            x: 50,
            y: 40,
            scale: 1,
          };
          setStickers((prev) => [...prev, newStk]);
          setActiveStickerId(newStk.id);
        } finally {
          setIsLocating(false);
          setShowStickerPicker(false);
        }
      },
      () => {
        setIsLocating(false);
        const newStk = {
          id: `stk-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          type: 'widget',
          widgetType: 'location',
          text: 'TP. Hồ Chí Minh',
          x: 50,
          y: 40,
          scale: 1,
        };
        setStickers((prev) => [...prev, newStk]);
        setActiveStickerId(newStk.id);
        setShowStickerPicker(false);
      },
      { timeout: 7000 }
    );
  };

  const handleAddCustomLocation = () => {
    if (!customLocationText.trim()) return;
    const newStk = {
      id: `stk-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      type: 'widget',
      widgetType: 'location',
      text: customLocationText.trim(),
      x: 50,
      y: 40,
      scale: 1,
    };
    setStickers((prev) => [...prev, newStk]);
    setActiveStickerId(newStk.id);
    setCustomLocationText('');
    setShowStickerPicker(false);
  };

  const handleSelectMentionFriend = (friend) => {
    const friendName = friend.name || friend.full_name || friend.username || 'Bạn bè';
    const friendHandle = friend.username || friendName.replace(/\s+/g, '').toLowerCase();
    const newStk = {
      id: `stk-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      type: 'widget',
      widgetType: 'mention',
      userId: friend.id,
      name: friendName,
      username: friendHandle,
      avatar: friend.avatar || friend.avatar_url || DEFAULT_AVATAR,
      text: `@${friendHandle}`,
      x: 50,
      y: 40,
      scale: 1,
    };
    setStickers((prev) => [...prev, newStk]);
    setActiveStickerId(newStk.id);
    setShowMentionPicker(false);
  };

  const handleCycleTimeStyle = (id, e) => {
    if (e) e.stopPropagation();
    const STYLES = ['digital', 'badge', 'neon', 'date_time'];
    setStickers((prev) =>
      prev.map((s) => {
        if (s.id !== id || s.widgetType !== 'time') return s;
        const currentStyle = s.timeStyle || 'digital';
        const nextStyle = STYLES[(STYLES.indexOf(currentStyle) + 1) % STYLES.length];
        return { ...s, timeStyle: nextStyle };
      })
    );
  };

  const handleEditStickerText = (id, field, value) => {
    setStickers((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [field]: value } : s))
    );
  };

  const handleAddSticker = (item) => {
    if (item.isCurrentLocation) {
      handleGetLiveLocation();
      return;
    }
    if (item.widgetType === 'mention') {
      setShowStickerPicker(false);
      setShowMentionPicker(true);
      return;
    }

    const newStk = {
      id: `stk-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      type: item.type,
      widgetType: item.widgetType || null,
      content: item.content || null,
      text: item.text || null,
      question: item.question || null,
      prompt: item.prompt || null,
      optionA: item.optionA || null,
      optionB: item.optionB || null,
      emoji: item.emoji || null,
      title: item.title || null,
      timeStyle: item.timeStyle || (item.widgetType === 'time' ? 'digital' : null),
      timeText: item.timeText || (item.widgetType === 'time' ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null),
      bg: item.bg || null,
      x: 50,
      y: 50,
      scale: 1,
    };
    setStickers((prev) => [...prev, newStk]);
    setActiveStickerId(newStk.id);
    setShowStickerPicker(false);
  };

  const handleRemoveSticker = (id, e) => {
    if (e) e.stopPropagation();
    setStickers((prev) => prev.filter((s) => s.id !== id));
    if (activeStickerId === id) setActiveStickerId(null);
  };

  const handleScaleSticker = (id, delta, e) => {
    if (e) e.stopPropagation();
    setStickers((prev) =>
      prev.map((s) => (s.id === id ? { ...s, scale: Math.max(0.6, Math.min(2.5, Number(((s.scale || 1) + delta).toFixed(1)))) } : s))
    );
  };

  const handleStickerDragStart = (id, e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    setActiveStickerId(id);
    const cardEl = cardRef.current;
    if (!cardEl) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const currentStk = stickers.find((s) => s.id === id);
    if (!currentStk) return;
    const initialPos = { x: currentStk.x, y: currentStk.y };
    const rect = cardEl.getBoundingClientRect();

    const onPointerMove = (moveEvent) => {
      moveEvent.preventDefault();
      const deltaX = moveEvent.clientX - startX;
      const deltaY = moveEvent.clientY - startY;

      let newX = initialPos.x + (deltaX / rect.width) * 100;
      let newY = initialPos.y + (deltaY / rect.height) * 100;

      newX = Math.max(10, Math.min(90, newX));
      newY = Math.max(10, Math.min(90, newY));

      setStickers((prev) =>
        prev.map((s) => (s.id === id ? { ...s, x: Math.round(newX), y: Math.round(newY) } : s))
      );
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleMusicDragStart = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const cardEl = cardRef.current;
    if (!cardEl) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const initialPos = { ...musicPos };
    const rect = cardEl.getBoundingClientRect();

    const onPointerMove = (moveEvent) => {
      moveEvent.preventDefault();
      const deltaX = moveEvent.clientX - startX;
      const deltaY = moveEvent.clientY - startY;

      let newXPercent = initialPos.x + (deltaX / rect.width) * 100;
      let newYPercent = initialPos.y + (deltaY / rect.height) * 100;

      newXPercent = Math.max(15, Math.min(85, newXPercent));
      newYPercent = Math.max(15, Math.min(88, newYPercent));

      setMusicPos({
        x: Math.round(newXPercent),
        y: Math.round(newYPercent),
      });
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  // Kéo thả linh hoạt các thành phần (Nhãn giờ & Văn bản)
  const handlePointerDown = (type, e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const card = cardRef.current;
    if (!card) return;

    const rect = card.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const initialPos = type === 'time' ? { ...timePos } : { ...textPos };

    const onPointerMove = (moveEvent) => {
      moveEvent.preventDefault();
      const deltaX = moveEvent.clientX - startX;
      const deltaY = moveEvent.clientY - startY;

      const deltaXPercent = (deltaX / rect.width) * 100;
      const deltaYPercent = (deltaY / rect.height) * 100;

      const newX = Math.min(88, Math.max(12, initialPos.x + deltaXPercent));
      const newY = Math.min(88, Math.max(12, initialPos.y + deltaYPercent));

      if (type === 'time') {
        setTimePos({ x: Math.round(newX), y: Math.round(newY) });
      } else {
        setTextPos({ x: Math.round(newX), y: Math.round(newY) });
      }
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  // Kéo các cạnh / góc để điều chỉnh kích cỡ chữ mượt mà
  const handleResizeStart = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const container = e.currentTarget.closest('[data-story-text-container]');
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const startX = e.clientX;
    const startY = e.clientY;
    const initialDist = Math.hypot(startX - centerX, startY - centerY);
    const initialScale = textScale;
    const minInitDist = Math.max(initialDist, 20);

    setIsResizing(true);

    const onPointerMove = (moveEvent) => {
      moveEvent.preventDefault();
      const currentDist = Math.hypot(moveEvent.clientX - centerX, moveEvent.clientY - centerY);
      const ratio = currentDist / minInitDist;
      let newScale = initialScale * ratio;
      newScale = Math.min(5.0, Math.max(0.3, parseFloat(newScale.toFixed(2))));
      setTextScale(newScale);
    };

    const onPointerUp = () => {
      setIsResizing(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');

    if (!isImage && !isVideo) {
      setErrorMsg('Vui lòng chọn hình ảnh (JPG, PNG) hoặc video (MP4, MOV)');
      return;
    }

    if (isVideo && file.size > 60 * 1024 * 1024) {
      setErrorMsg('Video không được vượt quá 60MB (tối đa 60 giây)');
      return;
    }

    if (isImage && file.size > 20 * 1024 * 1024) {
      setErrorMsg('Ảnh không được vượt quá 20MB');
      return;
    }

    // Nạp file vào bộ nhớ ngay khi chọn để tránh mất quyền truy cập URI tạm thời trên trình duyệt di động (Android/iOS)
    let safeFile = file;
    try {
      const buf = await file.arrayBuffer();
      safeFile = new File([buf], file.name || 'story.jpg', {
        type: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
      });
    } catch {
      safeFile = file;
    }

    setErrorMsg('');
    setMediaFile(safeFile);
    setMediaType(isVideo ? 'video' : 'image');
    setMediaPreview(URL.createObjectURL(safeFile));
    if (isVideo) {
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.onloadedmetadata = () => {
        const durationSeconds = Number(probe.duration);
        if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 60) {
          setErrorMsg('Video Tin không được dài quá 60 giây');
          setMediaFile(null);
          setMediaPreview(null);
          return;
        }
        setVideoMetadata({ durationSeconds, width: probe.videoWidth || null, height: probe.videoHeight || null });
      };
      probe.onerror = () => setErrorMsg('Không thể đọc metadata video');
      probe.src = URL.createObjectURL(safeFile);
    } else {
      setVideoMetadata({ durationSeconds: null, width: null, height: null });
    }
    setZoomLevel(1);
    setRotation(0);
    setTextScale(1);
    setTimePos({ x: 50, y: 16 });
    setTextPos({ x: 50, y: 50 });
    setMode('media');
  };

  const handleSubmit = async (force = false) => {
    setIsSubmitting(true);
    setErrorMsg('');

    try {
      let finalMediaUrl = null;
      let uploadRes = null;

      if (mode === 'media') {
        if (!mediaFile) {
          setErrorMsg('Vui lòng chọn hình ảnh hoặc video');
          setIsSubmitting(false);
          return;
        }
        if (mediaType === 'video' && !Number.isFinite(Number(videoMetadata.durationSeconds))) {
          setErrorMsg('Đang đọc thông tin video, vui lòng thử lại sau giây lát');
          setIsSubmitting(false);
          return;
        }

        let fileToUpload = mediaFile;

        // Luôn nén & chuẩn hóa ảnh qua Canvas để đảm bảo tốc độ tải lên nhanh trên điện thoại và không bị Failed to fetch
        if (mediaType === 'image') {
          fileToUpload = await exportEditedImage(mediaFile, {
            rotation,
            zoomLevel,
          });
        }

        uploadRes = await uploadStoryMedia(fileToUpload, mediaType === 'video' ? videoMetadata : undefined);
        finalMediaUrl = uploadRes.url;
      }

      const res = await createStoryApi({
        storyType: mode === 'text' ? 'text' : mediaType,
        mediaUrl: finalMediaUrl,
        videoDurationSeconds: mediaType === 'video' ? videoMetadata.durationSeconds : null,
        videoWidth: mediaType === 'video' ? videoMetadata.width : null,
        videoHeight: mediaType === 'video' ? videoMetadata.height : null,
        videoThumbnailUrl: mediaType === 'video' ? (uploadRes?.thumbnailUrl || null) : null,
        textContent: mode === 'text' ? textContent.trim() : (overlayText.trim() || altText.trim() || null),
        backgroundStyle: mode === 'text' ? {
          ...selectedGradient.style,
          fontFamily: selectedFont.font,
          textAlign: 'center',
          color: '#ffffff',
          textPos,
          textScale,
          isAiGenerated,
          music: selectedMusic ? {
            id: selectedMusic.id,
            title: selectedMusic.title,
            artist: selectedMusic.artist,
            category: selectedMusic.category,
            coverUrl: selectedMusic.coverUrl,
            audioUrl: selectedMusic.audioUrl,
            musicPos,
            musicScale,
            scale: musicScale,
            showSticker: musicShowSticker,
            displayMode: musicDisplayMode,
            duration: musicDuration,
            startTime: musicStartTime,
            lyrics: musicLyrics,
          } : null,
          stickers: stickers.length > 0 ? stickers : undefined,
        } : {
          zoomLevel,
          rotation,
          hasTimeSticker,
          timeText: currentTimeText,
          timePos,
          timeScale,
          overlayText: overlayText.trim() || null,
          overlayFont: overlayFont?.font || 'sans-serif',
          overlayColor: overlayColor || '#ffffff',
          textPos,
          textScale,
          altText: altText.trim() || null,
          isAiGenerated,
          music: selectedMusic ? {
            id: selectedMusic.id,
            title: selectedMusic.title,
            artist: selectedMusic.artist,
            category: selectedMusic.category,
            coverUrl: selectedMusic.coverUrl,
            audioUrl: selectedMusic.audioUrl,
            musicPos,
            musicScale,
            scale: musicScale,
            showSticker: musicShowSticker,
            displayMode: musicDisplayMode,
            duration: musicDuration,
            startTime: musicStartTime,
            lyrics: musicLyrics,
          } : null,
          stickers: stickers.length > 0 ? stickers : undefined,
        },
        privacy,
        forcePost: force,
      });

      // Nếu hệ thống kích hoạt Friendly Nudge cảnh báo từ ngữ
      if (res?.nudge) {
        setNudgeData(res);
        setIsSubmitting(false);
        return;
      }

      if (res?.success) {
        const createdStory = res.data || {};
        // Tự động gửi thẻ Mini Story chuẩn Instagram đến các bạn bè được nhắc tên (@ mention)
        const mentions = stickers.filter((s) => s.type === 'widget' && s.widgetType === 'mention' && s.userId);
        for (const m of mentions) {
          if (m.userId && String(m.userId) !== String(currentUser?.id)) {
            try {
              const mentionRefPayload = {
                kind: 'mention',
                storyId: createdStory.id,
                authorId: currentUser?.id,
                authorName: currentUser?.name || currentUser?.full_name || 'Người dùng',
                authorUsername: currentUser?.username || '',
                mentionedUserId: m.userId,
                mentionedUsername: (m.text || '').replace(/^@/, '') || m.username || m.name || 'banbe',
                storyType: mode === 'text' ? 'text' : mediaType,
                mediaUrl: finalMediaUrl || createdStory.mediaUrl || null,
                textContent:
                  mode === 'text'
                    ? textContent.trim().slice(0, 120)
                    : (overlayText.trim() || altText.trim() || '').slice(0, 120) || null,
                bgStyle:
                  mode === 'text'
                    ? {
                        background: selectedGradient.style?.background || null,
                        fontFamily: selectedFont?.font || null,
                      }
                    : null,
                expiresAt:
                  createdStory.expiresAt ||
                  new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                createdAt: createdStory.createdAt || new Date().toISOString(),
              };
              messageService
                .sendMessage(m.userId, `[STORY_REF:${JSON.stringify(mentionRefPayload)}]`)
                .catch(() => {});
            } catch (mentionMsgErr) {
              console.warn('Lỗi gửi tin nhắn nhắc tên:', mentionMsgErr);
            }
          }
        }

        if (onStoryCreated) onStoryCreated(res.data);
        handleClose();
      }
    } catch (err) {
      setErrorMsg(err.message || 'Không thể đăng tin. Vui lòng thử lại sau.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const userName = currentUser?.name || currentUser?.full_name || 'Bùi Minh Trọng';
  const userAvatar = currentUser?.avatar || currentUser?.avatar_url || DEFAULT_AVATAR;

  return createPortal(
    <div 
      className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) handleClose();
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* MÀN HÌNH 1: BẢNG CHỌN BAN ĐẦU (TẠO TIN VĂN BẢN HOẶC ẢNH/VIDEO) */}
      {!mode && (
        <div 
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-scale-up"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
              <Sparkles className="w-6 h-6 text-blue-600" />
              <span>Tạo tin của bạn</span>
            </h2>
            <button 
              onClick={handleClose}
              className="p-2 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {errorMsg && (
            <p role="alert" className="mx-8 mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-400">
              {errorMsg}
            </p>
          )}
          {/* Cards selection */}
          <div className="p-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <button
              onClick={() => setMode('text')}
              className="group p-8 rounded-3xl border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-blue-500 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-blue-50/50 dark:hover:bg-blue-950/20 transition-all flex flex-col items-center justify-center text-center gap-4 cursor-pointer"
            >
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-purple-500/25 group-hover:scale-105 transition">
                <Type className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">Tạo tin văn bản</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Viết thông điệp trên nền màu chuyển sắc hoặc màu đơn phong phú
                </p>
              </div>
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="group p-8 rounded-3xl border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-blue-500 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-blue-50/50 dark:hover:bg-blue-950/20 transition-all flex flex-col items-center justify-center text-center gap-4 cursor-pointer"
            >
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-600 to-cyan-500 flex items-center justify-center text-white shadow-lg shadow-blue-500/25 group-hover:scale-105 transition">
                <ImageIcon className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">Tạo tin ảnh hoặc video</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Kéo thả vị trí chữ, giờ, phóng to, xoay ảnh và chèn nhãn nghệ thuật
                </p>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* MÀN HÌNH 2: STUDIO TẠO TIN FACEBOOK-STYLE (Tối ưu hiển thị song song Khung Xem Trước 9:16 trên Điện thoại & Máy tính) */}
      {mode && (
        <div 
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-6xl h-[95dvh] sm:h-[92vh] max-h-[880px] bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row overflow-hidden animate-scale-up"
        >
          {/* CỘT TRÁI (TRÊN DESKTOP) / PHẦN DƯỚI (TRÊN MOBILE): SIDEBAR ĐIỀU KHIỂN & CÀI ĐẶT */}
          <div className="order-2 lg:order-1 w-full lg:w-[360px] xl:w-[380px] flex-1 min-h-0 lg:h-full lg:shrink-0 border-t lg:border-t-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col bg-white dark:bg-slate-900 z-20">
            
            {/* Header Sidebar (Hiển thị đầy đủ trên Desktop, thu gọn trên Mobile vì Mobile đã có thanh tiêu đề trên Khung Xem Trước) */}
            <div className="hidden lg:flex p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setMode(null)}
                  className="p-1.5 -ml-1 text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition cursor-pointer"
                  title="Quay lại chọn định dạng"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h2 className="text-xl font-black text-slate-900 dark:text-white">Tin của bạn</h2>
              </div>

              {/* Nút Cài đặt quyền riêng tư (Icon Bánh răng) */}
              <div className="relative">
                <button
                  onClick={() => setShowPrivacyMenu(!showPrivacyMenu)}
                  className={`p-2 rounded-full transition cursor-pointer ${
                    showPrivacyMenu 
                      ? 'bg-blue-100 dark:bg-blue-950 text-blue-600' 
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title="Quyền riêng tư của tin"
                >
                  <Settings className="w-5 h-5" />
                </button>

                {/* Popover Quyền riêng tư */}
                {showPrivacyMenu && (
                  <div className="absolute right-0 top-11 w-64 p-2 bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 z-50 animate-scale-up">
                    <p className="px-3 py-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      Quyền riêng tư
                    </p>
                    {PRIVACY_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const isSelected = privacy === opt.id;
                      return (
                        <button
                          key={opt.id}
                          onClick={() => {
                            setPrivacy(opt.id);
                            setShowPrivacyMenu(false);
                          }}
                          className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left transition cursor-pointer ${
                            isSelected 
                              ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-semibold' 
                              : 'hover:bg-slate-50 dark:hover:bg-slate-700/50 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <Icon className="w-4 h-4 text-slate-500" />
                            <div>
                              <p className="text-xs font-medium">{opt.label}</p>
                              <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight">{opt.desc}</p>
                            </div>
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-blue-600" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Thông tin tác giả & Tag đối tượng xem tin (Thu gọn trên Mobile để nhường không gian cho công cụ chỉnh sửa) */}
            <div className="px-3.5 py-2 sm:px-4 sm:py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={userAvatar}
                  alt={userName}
                  className="w-8 h-8 sm:w-10 sm:h-10 rounded-full object-cover ring-2 ring-blue-500/30 shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">{userName}</p>
                  <div className="relative inline-block mt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowPrivacyMenu(!showPrivacyMenu)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 transition cursor-pointer border border-slate-200 dark:border-slate-700"
                    title="Nhấn để thay đổi đối tượng xem tin"
                  >
                    {(() => {
                      const opt = PRIVACY_OPTIONS.find(p => p.id === privacy) || PRIVACY_OPTIONS[0];
                      const Icon = opt.icon;
                      return (
                        <>
                          <Icon className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                          <span>{opt.label}</span>
                          <ChevronDown className="w-3 h-3 text-slate-400" />
                        </>
                      );
                    })()}
                  </button>

                  {/* Popover Quyền riêng tư ngay dưới Tag */}
                  {showPrivacyMenu && (
                    <div className="absolute left-0 top-8 w-64 p-2 bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 z-50 animate-scale-up">
                      <p className="px-3 py-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Đối tượng xem tin
                      </p>
                      {PRIVACY_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const isSelected = privacy === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setPrivacy(opt.id);
                              setShowPrivacyMenu(false);
                            }}
                            className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left transition cursor-pointer ${
                              isSelected 
                                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-semibold' 
                                : 'hover:bg-slate-50 dark:hover:bg-slate-700/50 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <Icon className="w-4 h-4 text-slate-500" />
                              <div>
                                <p className="text-xs font-medium">{opt.label}</p>
                                <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight">{opt.desc}</p>
                              </div>
                            </div>
                            {isSelected && <Check className="w-4 h-4 text-blue-600" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
              </div>

              {/* Nút mở rộng / thu gọn không gian chỉnh sửa trên điện thoại */}
              <button
                type="button"
                onClick={() => setMobileExpandPreview(!mobileExpandPreview)}
                className="lg:hidden px-2.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 text-[11px] font-bold flex items-center gap-1 border border-blue-200/70 dark:border-blue-800/60 shrink-0 cursor-pointer"
              >
                <Move className="w-3.5 h-3.5" />
                <span>{mobileExpandPreview ? 'Mở công cụ' : 'Phóng to khung sửa'}</span>
              </button>
            </div>

            {/* NỘI DUNG ĐIỀU KHIỂN CHÍNH CUỘN ĐƯỢC */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3.5 sm:space-y-4">

              {/* Thông báo lỗi nếu có */}
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2 animate-fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Friendly Nudge nếu AI cảnh báo */}
              {nudgeData && (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs space-y-2">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertCircle className="w-4 h-4 text-amber-600" />
                    <span>Nhắc nhở thân thiện từ NexusAI</span>
                  </div>
                  <p className="text-amber-800 dark:text-amber-300 leading-relaxed">{nudgeData.message}</p>
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => setNudgeData(null)}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                    >
                      Sửa lại
                    </button>
                    <button
                      onClick={() => handleSubmit(true)}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold cursor-pointer"
                    >
                      Vẫn đăng
                    </button>
                  </div>
                </div>
              )}

              {/* === NẾU LÀ MODE VĂN BẢN (TEXT STORY) === */}
              {mode === 'text' && (
                <>
                  {/* Ô nhập nội dung văn bản */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Nội dung tin
                    </label>
                    <textarea
                      value={textContent}
                      onChange={(e) => setTextContent(e.target.value)}
                      placeholder="Bắt đầu nhập nội dung tin..."
                      rows={4}
                      maxLength={500}
                      className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none transition"
                    />
                    <div className="text-right text-[11px] text-slate-400 mt-1">
                      {textContent.length}/500
                    </div>
                  </div>

                  {/* Chọn kiểu chữ (Dropdown với 10 font phong phú) */}
                  <div className="relative">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Kiểu chữ ({FONT_OPTIONS.length} phông đa dạng)
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsFontDropdownOpen(!isFontDropdownOpen)}
                      className="w-full flex items-center justify-between p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold hover:border-slate-300 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-500">Aa</span>
                        <span style={{ fontFamily: selectedFont.font }}>{selectedFont.label}</span>
                      </div>
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    </button>

                    {isFontDropdownOpen && (
                      <div className="absolute left-0 right-0 top-16 max-h-64 overflow-y-auto p-1.5 bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 z-40 animate-scale-up">
                        {FONT_OPTIONS.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              setSelectedFont(f);
                              setIsFontDropdownOpen(false);
                            }}
                            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left text-sm transition cursor-pointer ${
                              selectedFont.id === f.id
                                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-bold'
                                : 'hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200'
                            }`}
                            style={{ fontFamily: f.font }}
                          >
                            <span>{f.sample}</span>
                            {selectedFont.id === f.id && <Check className="w-4 h-4 text-blue-600" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Điều chỉnh kích cỡ chữ (Slider & Nút +/-) */}
                  <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Kích cỡ chữ
                      </label>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-md">
                          {Math.round(textScale * 100)}%
                        </span>
                        {textScale !== 1 && (
                          <button
                            type="button"
                            onClick={() => setTextScale(1)}
                            className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                            title="Đặt lại 100%"
                          >
                            Đặt lại
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTextScale((s) => Math.max(0.3, parseFloat((s - 0.1).toFixed(2))))}
                        className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                        title="Giảm cỡ chữ"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="range"
                        min="0.3"
                        max="5.0"
                        step="0.05"
                        value={textScale}
                        onChange={(e) => setTextScale(parseFloat(e.target.value))}
                        className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setTextScale((s) => Math.min(5.0, parseFloat((s + 0.1).toFixed(2))))}
                        className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                        title="Tăng cỡ chữ"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500">
                      Mẹo: Kéo các góc của khung chữ trên màn hình xem trước để phóng to/thu nhỏ
                    </p>
                  </div>

                  {/* Bảng chọn Phông nền (Màu chuyển sắc) */}
                  <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                    <div className="mb-3">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">Phông nền</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Màu chuyển sắc</p>
                    </div>

                    <div className="grid grid-cols-6 sm:grid-cols-6 gap-2.5">
                      {GRADIENT_PRESETS.map((preset) => {
                        const isSelected = selectedGradient.id === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setSelectedGradient(preset)}
                            className={`w-8 h-8 rounded-full border border-black/10 dark:border-white/10 shadow-xs transition transform hover:scale-110 cursor-pointer ${
                              isSelected ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-900 scale-110' : ''
                            }`}
                            style={preset.style}
                            title={preset.label}
                          />
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {/* === NẾU LÀ MODE MEDIA (IMAGE / VIDEO STORY) === */}
              {mode === 'media' && (
                <div className="space-y-3">
                  {/* Mục 1: Thêm văn bản lên ảnh */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setIsAddingText(!isAddingText)}
                      className={`w-full flex items-center justify-between p-3.5 text-left text-sm font-semibold transition cursor-pointer ${
                        isAddingText 
                          ? 'bg-blue-50/80 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400' 
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-slate-500">Aa</span>
                        <span>Thêm văn bản</span>
                      </div>
                      <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isAddingText ? 'rotate-180' : ''}`} />
                    </button>

                    {isAddingText && (
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-850 border-t border-slate-200 dark:border-slate-800 space-y-3 animate-fade-in">
                        <textarea
                          value={overlayText}
                          onChange={(e) => setOverlayText(e.target.value)}
                          placeholder="Nhập nội dung văn bản lên ảnh..."
                          rows={2}
                          className="w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />

                        {/* Chọn màu chữ */}
                        <div>
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">Màu chữ</p>
                          <div className="flex items-center gap-2">
                            {TEXT_COLORS.map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => setOverlayColor(c)}
                                className={`w-6 h-6 rounded-full border border-black/20 shadow-xs transition transform hover:scale-110 cursor-pointer ${
                                  overlayColor === c ? 'ring-2 ring-blue-500 ring-offset-1 scale-110' : ''
                                }`}
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                        </div>

                        {/* Chọn phông chữ nghệ thuật cho overlay */}
                        <div className="relative">
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">Kiểu chữ ({FONT_OPTIONS.length} tùy chọn)</p>
                          <button
                            type="button"
                            onClick={() => setIsOverlayFontDropdownOpen(!isOverlayFontDropdownOpen)}
                            className="w-full flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold hover:border-slate-300 transition cursor-pointer"
                          >
                            <span style={{ fontFamily: overlayFont.font }}>{overlayFont.label}</span>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                          </button>

                          {isOverlayFontDropdownOpen && (
                            <div className="absolute left-0 right-0 top-16 max-h-52 overflow-y-auto p-1.5 bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 z-50 animate-scale-up">
                              {FONT_OPTIONS.map((f) => (
                                <button
                                  key={f.id}
                                  type="button"
                                  onClick={() => {
                                    setOverlayFont(f);
                                    setIsOverlayFontDropdownOpen(false);
                                  }}
                                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                                    overlayFont.id === f.id
                                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-bold'
                                      : 'hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200'
                                  }`}
                                  style={{ fontFamily: f.font }}
                                >
                                  <span>{f.sample}</span>
                                  {overlayFont.id === f.id && <Check className="w-3.5 h-3.5 text-blue-600" />}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Điều chỉnh kích cỡ chữ overlay */}
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between">
                            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Kích cỡ chữ</p>
                            <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
                              {Math.round(textScale * 100)}%
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setTextScale((s) => Math.max(0.3, parseFloat((s - 0.1).toFixed(2))))}
                              className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                              title="Giảm cỡ chữ"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="range"
                              min="0.3"
                              max="5.0"
                              step="0.05"
                              value={textScale}
                              onChange={(e) => setTextScale(parseFloat(e.target.value))}
                              className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                            />
                            <button
                              type="button"
                              onClick={() => setTextScale((s) => Math.min(5.0, parseFloat((s + 0.1).toFixed(2))))}
                              className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                              title="Tăng cỡ chữ"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Mục 2: Thêm thời gian (Timestamp Sticker) */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setHasTimeSticker(!hasTimeSticker)}
                      className={`w-full flex items-center justify-between p-3.5 rounded-2xl border transition cursor-pointer ${
                        hasTimeSticker 
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-800 text-blue-600 dark:text-blue-400' 
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Clock className="w-5 h-5 text-slate-500" />
                        <span className="text-sm font-semibold">Thêm thời gian</span>
                      </div>
                      {hasTimeSticker && (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-600 text-white">
                          {currentTimeText || 'Bật'}
                        </span>
                      )}
                    </button>

                    {hasTimeSticker && (
                      <div className="mt-2 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2 animate-fade-in">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Kích cỡ giờ</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-md">
                              {Math.round(timeScale * 100)}%
                            </span>
                            {timeScale !== 1 && (
                              <button
                                type="button"
                                onClick={() => setTimeScale(1)}
                                className="text-[10px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                                title="Đặt lại 100%"
                              >
                                Đặt lại
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setTimeScale((t) => Math.max(0.5, parseFloat((t - 0.1).toFixed(2))))}
                            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                            title="Thu nhỏ nhãn giờ"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="range"
                            min="0.5"
                            max="3.0"
                            step="0.05"
                            value={timeScale}
                            onChange={(e) => setTimeScale(parseFloat(e.target.value))}
                            className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                          />
                          <button
                            type="button"
                            onClick={() => setTimeScale((t) => Math.min(3.0, parseFloat((t + 0.1).toFixed(2))))}
                            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                            title="Phóng to nhãn giờ"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Mục 3: Văn bản thay thế (Alt Text / Chú thích ảnh) */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setIsAddingAltText(!isAddingAltText)}
                      className={`w-full flex items-center justify-between p-3.5 text-left text-sm font-semibold transition cursor-pointer ${
                        isAddingAltText 
                          ? 'bg-blue-50/80 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400' 
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <FileText className="w-5 h-5 text-slate-500" />
                        <span>Văn bản thay thế</span>
                      </div>
                      <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isAddingAltText ? 'rotate-180' : ''}`} />
                    </button>

                    {isAddingAltText && (
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-850 border-t border-slate-200 dark:border-slate-800 animate-fade-in">
                        <input
                          type="text"
                          value={altText}
                          onChange={(e) => setAltText(e.target.value)}
                          placeholder="Mô tả ngắn gọn nội dung hình ảnh..."
                          className="w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* MỤC ÂM NHẠC CHO STORY (CHÈN NHẠC NỀN CHUẨN FACEBOOK & INSTAGRAM) */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/50 dark:bg-slate-850">
                <div className="p-3.5 flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`p-2 rounded-xl shrink-0 ${selectedMusic ? 'bg-gradient-to-tr from-purple-600 to-pink-600 text-white shadow-sm' : 'bg-purple-500/10 text-purple-600 dark:text-purple-400'}`}>
                      <Music className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-[140px]">
                        {selectedMusic ? selectedMusic.title : 'Âm nhạc cho tin'}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate max-w-[140px]">
                        {selectedMusic ? `${selectedMusic.artist}` : 'Chèn giai điệu bài hát vào Story'}
                      </p>
                    </div>
                  </div>

                  {selectedMusic ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowMusicPicker(true)}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 hover:bg-purple-100 transition cursor-pointer"
                      >
                        Đổi bài
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveSong}
                        className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                        title="Gỡ bài hát"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowMusicPicker(true)}
                      className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Chọn nhạc</span>
                    </button>
                  )}
                </div>

                {/* Các tùy chọn chi tiết khi đã chọn nhạc: Ẩn/Hiện icon, Lyrics, Thời lượng & Đoạn phát */}
                {selectedMusic && (
                  <div className="p-3.5 pt-0 space-y-3 border-t border-slate-200/60 dark:border-slate-800/60 animate-fade-in text-xs">
                    {/* 1. Tùy chọn Ẩn / Hiện icon nhạc */}
                    <div className="flex items-center justify-between pt-2">
                      <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                        {musicShowSticker ? <Eye className="w-4 h-4 text-purple-500" /> : <EyeOff className="w-4 h-4 text-slate-400" />}
                        <span>Hiển thị nhãn âm nhạc trên tin</span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={musicShowSticker}
                        onClick={() => setMusicShowSticker(!musicShowSticker)}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                          musicShowSticker ? 'bg-purple-600' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ${
                            musicShowSticker ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {/* 2. Kiểu hiển thị (Display Mode): Nhãn đĩa / Bìa Album */}
                    {musicShowSticker && (
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Kiểu hiển thị trên Story:
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setMusicDisplayMode('badge')}
                            className={`px-3 py-2 rounded-xl font-bold text-xs border transition flex items-center justify-center gap-1.5 cursor-pointer ${
                              musicDisplayMode === 'badge'
                                ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            <span>🎵 Đĩa quay Vinyl</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setMusicDisplayMode('card')}
                            className={`px-3 py-2 rounded-xl font-bold text-xs border transition flex items-center justify-center gap-1.5 cursor-pointer ${
                              musicDisplayMode === 'card'
                                ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            <span>💽 Thẻ Album</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 2.1. Kéo chỉnh kích thước nhãn dán âm nhạc (Music Scale) */}
                    {musicShowSticker && (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400 font-medium">Kích thước nhãn dán:</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setMusicScale((s) => Math.max(0.5, Number((s - 0.1).toFixed(1))))}
                              className="w-5 h-5 rounded-md bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 flex items-center justify-center font-bold text-xs cursor-pointer"
                              title="Thu nhỏ"
                            >
                              -
                            </button>
                            <span className="font-bold text-purple-600 dark:text-purple-400 min-w-[36px] text-center">
                              {Math.round(musicScale * 100)}%
                            </span>
                            <button
                              type="button"
                              onClick={() => setMusicScale((s) => Math.min(2.5, Number((s + 0.1).toFixed(1))))}
                              className="w-5 h-5 rounded-md bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 flex items-center justify-center font-bold text-xs cursor-pointer"
                              title="Phóng to"
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <input
                          type="range"
                          min="0.5"
                          max="2.5"
                          step="0.05"
                          value={musicScale}
                          onChange={(e) => setMusicScale(parseFloat(e.target.value))}
                          className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-purple-600"
                        />
                      </div>
                    )}

                    {/* 3. Chọn thời lượng phát nhạc & Đoạn nhạc bắt đầu */}
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Thời lượng phát:</span>
                        <div className="flex items-center gap-1 bg-slate-200 dark:bg-slate-800 p-0.5 rounded-lg">
                          <button
                            type="button"
                            onClick={() => setMusicDuration(15)}
                            className={`px-2 py-0.5 rounded-md font-bold text-[11px] transition ${
                              musicDuration === 15 ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-purple-300 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            15s
                          </button>
                          <button
                            type="button"
                            onClick={() => setMusicDuration(30)}
                            className={`px-2 py-0.5 rounded-md font-bold text-[11px] transition ${
                              musicDuration === 30 ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-purple-300 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            30s
                          </button>
                        </div>
                      </div>

                      {/* Thanh trượt chọn đoạn nhạc bắt đầu */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400">Đoạn nhạc bắt đầu:</span>
                          <span className="font-bold text-purple-600 dark:text-purple-400">
                            0:{String(musicStartTime).padStart(2, '0')} - 0:{String(Math.min(30, musicStartTime + musicDuration)).padStart(2, '0')}
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max={30 - musicDuration > 0 ? 30 - musicDuration : 15}
                          value={musicStartTime}
                          onChange={(e) => handleMusicStartTimeChange(e.target.value)}
                          className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-purple-600"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* MỤC NHÃN DÁN & ICON (STICKERS CHO STORY) */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/50 dark:bg-slate-850">
                <div className="p-3.5 flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 rounded-xl bg-pink-500/10 text-pink-600 dark:text-pink-400 shrink-0">
                      <Smile className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        Nhãn dán & Emojis
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {stickers.length > 0 ? `Đã thêm ${stickers.length} nhãn dán vào tin` : 'Chèn icon, cảm xúc, sticker vào Story'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowStickerPicker(true)}
                    className="px-3 py-1.5 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm sticker</span>
                  </button>
                </div>
              </div>

              {/* MỤC CHUNG: THÊM NHÃN AI (AI LABELING TOGGLE) */}
              <div className="pt-2">
                <div className="flex items-start justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                  <div className="flex items-start gap-2.5">
                    <div className="p-1.5 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">Thêm nhãn AI</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">
                        Chúng tôi yêu cầu bạn gắn nhãn cho một số nội dung nhất định tạo bằng AI và cảm giác như thật.{' '}
                        <span className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">Tìm hiểu thêm</span>
                      </p>
                    </div>
                  </div>

                  {/* Switch Toggle */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAiGenerated}
                    onClick={() => setIsAiGenerated(!isAiGenerated)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      isAiGenerated ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        isAiGenerated ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

            </div>

            {/* THANH THAO TÁC CỐ ĐỊNH Ở DƯỚI (NÚT BỎ & CHIA SẺ LÊN TIN) */}
            <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="px-4 sm:px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm transition cursor-pointer"
              >
                Bỏ
              </button>
              <button
                type="button"
                onClick={() => handleSubmit(false)}
                disabled={isSubmitting || (mode === 'text' && !textContent.trim()) || (mode === 'media' && !mediaFile)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm transition shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang đăng...</span>
                  </>
                ) : (
                  <span>Chia sẻ lên tin</span>
                )}
              </button>
            </div>
          </div>

          {/* CỘT PHẢI (TRÊN DESKTOP) / PHẦN TRÊN (TRÊN MOBILE): KHUNG XEM TRƯỚC 9:16 VỚI HỖ TRỢ KÉO THẢ */}
          <div
            className={`order-1 lg:order-2 ${
              mobileExpandPreview ? 'h-[62dvh] sm:h-[64vh]' : 'h-[44dvh] sm:h-[48vh]'
            } lg:h-auto lg:flex-1 shrink-0 flex flex-col bg-[#18191a] relative overflow-hidden transition-[height] duration-300`}
          >
            {/* Header Xem trước */}
            <div className="px-3.5 py-2.5 sm:px-6 sm:py-4 flex items-center justify-between text-white/90 z-20 shrink-0">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMode(null)}
                  className="lg:hidden p-1.5 -ml-1 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
                  title="Quay lại"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <span className="text-xs sm:text-sm font-bold tracking-wide shrink-0">Xem trước</span>
                <span className="text-[10px] sm:text-[11px] text-white/60 flex items-center gap-1 bg-white/10 px-2 sm:px-2.5 py-0.5 rounded-full truncate">
                  <Move className="w-3 h-3 text-blue-400 shrink-0" />
                  <span className="truncate">Kéo thả chữ, giờ & sticker</span>
                </span>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {(timePos.x !== 50 || timePos.y !== 16 || textPos.x !== 50 || textPos.y !== 50 || textScale !== 1) && (
                  <button
                    type="button"
                    onClick={() => {
                      setTimePos({ x: 50, y: 16 });
                      setTextPos({ x: 50, y: 50 });
                      setTextScale(1);
                    }}
                    className="p-1.5 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer flex items-center gap-1 text-xs"
                    title="Đặt lại vị trí & kích cỡ mặc định"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span className="text-[10px] hidden sm:inline">Đặt lại</span>
                  </button>
                )}
                <button
                  onClick={handleClose}
                  className="p-1.5 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  <X className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>
              </div>
            </div>

            {/* Vùng Canvas hiển thị điện thoại 9:16 */}
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-2 sm:p-4 lg:p-6 overflow-hidden relative">
              
              {/* Thẻ Story 9:16 - Gắn ref để tính tọa độ kéo thả */}
              <div 
                ref={cardRef}
                className={`${
                  mobileExpandPreview
                    ? 'w-[242px] h-[428px] sm:w-[285px] sm:h-[506px]'
                    : 'w-[188px] h-[332px] sm:w-[250px] sm:h-[444px]'
                } lg:w-[310px] lg:h-[540px] rounded-2xl shadow-2xl relative flex items-center justify-center overflow-hidden transition-all duration-300 border border-white/15 select-none touch-none`}
                style={mode === 'text' ? selectedGradient.style : { backgroundColor: '#000000' }}
              >
                {/* 1. HIỂN THỊ TIN VĂN BẢN (Kéo thả di chuyển vị trí & kéo các góc để chỉnh kích cỡ) */}
                {mode === 'text' && (
                  <div className="w-full h-full relative">
                    <div
                      data-story-text-container
                      onPointerDown={(e) => handlePointerDown('text', e)}
                      className={`absolute z-30 cursor-grab active:cursor-grabbing select-none group/text transition-shadow duration-150 max-w-[90%] ${
                        isResizing ? 'ring-2 ring-blue-500 rounded-2xl shadow-xl' : ''
                      }`}
                      style={{
                        left: `${textPos.x}%`,
                        top: `${textPos.y}%`,
                        transform: 'translate(-50%, -50%)',
                        fontFamily: selectedFont.font,
                      }}
                      title="Kéo giữa để di chuyển • Kéo các góc để phóng to/thu nhỏ"
                    >
                      {/* Bounding box với viền đứt đoạn nghệ thuật và các nút kéo góc/cạnh */}
                      <div className="relative p-3 rounded-2xl border-2 border-dashed border-white/40 hover:border-blue-400/90 group-hover/text:border-blue-400 bg-black/10 backdrop-blur-xs transition-colors">
                        {/* Đám mây nghệ thuật làm nền cho chữ */}
                        <div className="absolute inset-0 -z-10 flex items-center justify-center pointer-events-none opacity-25">
                          <svg viewBox="0 0 200 135" className="w-full h-auto text-white fill-current filter blur-[1px]">
                            <path d="M 45 110 
                                     A 30 30 0 0 1 25 58 
                                     A 38 38 0 0 1 76 32 
                                     A 44 44 0 0 1 140 38 
                                     A 34 34 0 0 1 176 78 
                                     A 30 30 0 0 1 155 110 
                                     Z" />
                          </svg>
                        </div>
                        {/* Góc Trên-Trái (NW) */}
                        <div
                          onPointerDown={handleResizeStart}
                          className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow-md cursor-nwse-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                          title="Kéo góc để chỉnh kích cỡ chữ"
                        />
                        {/* Góc Trên-Phải (NE) */}
                        <div
                          onPointerDown={handleResizeStart}
                          className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow-md cursor-nesw-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                          title="Kéo góc để chỉnh kích cỡ chữ"
                        />
                        {/* Góc Dưới-Trái (SW) */}
                        <div
                          onPointerDown={handleResizeStart}
                          className="absolute -bottom-2 -left-2 w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow-md cursor-nesw-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                          title="Kéo góc để chỉnh kích cỡ chữ"
                        />
                        {/* Góc Dưới-Phải (SE) */}
                        <div
                          onPointerDown={handleResizeStart}
                          className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow-md cursor-nwse-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                          title="Kéo góc để chỉnh kích cỡ chữ"
                        />
                        {/* Cạnh Trái (W) */}
                        <div
                          onPointerDown={handleResizeStart}
                          className="absolute top-1/2 -left-2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-blue-500 shadow-md cursor-ew-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                          title="Kéo cạnh để chỉnh kích cỡ chữ"
                        />
                        {/* Cạnh Phải (E) */}
                        <div
                          onPointerDown={handleResizeStart}
                          className="absolute top-1/2 -right-2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-blue-500 shadow-md cursor-ew-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                          title="Kéo cạnh để chỉnh kích cỡ chữ"
                        />

                        {/* Badge kích cỡ phần trăm */}
                        <div className="absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-blue-600/95 text-white text-[10px] font-bold shadow-lg pointer-events-none whitespace-nowrap z-40 flex items-center gap-1">
                          <span>Cỡ chữ:</span>
                          <span>{Math.round(textScale * 100)}%</span>
                        </div>

                        <p 
                          className="text-white font-bold break-words max-w-full drop-shadow-md text-center leading-relaxed pointer-events-none transition-[font-size] duration-75"
                          style={{
                            fontSize: `${Math.round(24 * textScale)}px`,
                            lineHeight: 1.35,
                          }}
                        >
                          {textContent.trim() || (
                            <span className="text-white/60 font-semibold" style={{ fontSize: `${Math.round(18 * textScale)}px` }}>
                              Bắt đầu nhập nội dung tin...
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Icon mặt cười góc phải dưới */}
                    <div className="absolute bottom-4 right-4 z-10 pointer-events-none">
                      <div className="p-1.5 rounded-full bg-white/20 text-white backdrop-blur-md">
                        <Smile className="w-5 h-5" />
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. HIỂN THỊ TIN MEDIA (ẢNH / VIDEO) */}
                {mode === 'media' && mediaPreview && (
                  <div className="relative w-full h-full flex items-center justify-center bg-black overflow-hidden">
                    {/* Nền mờ Ambient phía sau */}
                    <div 
                      className="absolute inset-0 bg-cover bg-center blur-2xl opacity-50 scale-125 pointer-events-none"
                      style={{ backgroundImage: `url(${mediaPreview})` }}
                    />

                    {/* Đối tượng Media chính áp dụng xoay và zoom */}
                    {mediaType === 'image' ? (
                      <img
                        src={mediaPreview}
                        alt="Preview"
                        className="relative z-10 w-full h-full object-contain transition-transform duration-150 pointer-events-none"
                        style={{
                          transform: `rotate(${rotation}deg) scale(${zoomLevel})`,
                        }}
                      />
                    ) : (
                      <video
                        src={mediaPreview}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="relative z-10 w-full h-full object-contain transition-transform duration-150 pointer-events-none"
                        style={{
                          transform: `rotate(${rotation}deg) scale(${zoomLevel})`,
                        }}
                      />
                    )}

                    {/* Nhãn thời gian (Timestamp Sticker) - Kéo thả di chuyển được */}
                    {hasTimeSticker && currentTimeText && (
                      <div 
                        onPointerDown={(e) => handlePointerDown('time', e)}
                        className="absolute z-30 select-none cursor-grab active:cursor-grabbing group/time"
                        style={{
                          left: `${timePos.x}%`,
                          top: `${timePos.y}%`,
                          transform: `translate(-50%, -50%) scale(${timeScale})`,
                        }}
                        title="Kéo thả để di chuyển vị trí giờ"
                      >
                        <div className="px-3.5 py-1.5 rounded-full bg-black/50 backdrop-blur-md text-white font-bold text-xs tracking-wider border border-white/25 shadow-xl flex items-center gap-1.5 group-hover/time:ring-2 group-hover/time:ring-blue-400 group-hover/time:scale-105 transition-transform duration-100">
                          <Clock className="w-3.5 h-3.5 text-blue-300" />
                          <span>{currentTimeText}</span>
                        </div>
                      </div>
                    )}

                    {/* Chữ chèn lên ảnh (Overlay Text) - Kéo thả di chuyển & kéo các góc chỉnh cỡ */}
                    {overlayText && overlayText.trim() && (
                      <div 
                        data-story-text-container
                        onPointerDown={(e) => handlePointerDown('text', e)}
                        className={`absolute z-30 select-none cursor-grab active:cursor-grabbing group/text max-w-[88%] transition-shadow duration-150 ${
                          isResizing ? 'ring-2 ring-blue-500 rounded-2xl shadow-xl' : ''
                        }`}
                        style={{ 
                          left: `${textPos.x}%`,
                          top: `${textPos.y}%`,
                          transform: 'translate(-50%, -50%)',
                          fontFamily: overlayFont.font, 
                          color: overlayColor 
                        }}
                        title="Kéo giữa để di chuyển • Kéo các góc để phóng to/thu nhỏ"
                      >
                        <div className="relative p-2.5 rounded-2xl border-2 border-dashed border-white/50 hover:border-blue-400/90 group-hover/text:border-blue-400 bg-black/25 backdrop-blur-xs transition-colors text-center">
                          {/* Góc Trên-Trái (NW) */}
                          <div
                            onPointerDown={handleResizeStart}
                            className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow-md cursor-nwse-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                            title="Kéo góc để chỉnh kích cỡ chữ"
                          />
                          {/* Góc Trên-Phải (NE) */}
                          <div
                            onPointerDown={handleResizeStart}
                            className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow-md cursor-nesw-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                            title="Kéo góc để chỉnh kích cỡ chữ"
                          />
                          {/* Góc Dưới-Trái (SW) */}
                          <div
                            onPointerDown={handleResizeStart}
                            className="absolute -bottom-2 -left-2 w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow-md cursor-nesw-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                            title="Kéo góc để chỉnh kích cỡ chữ"
                          />
                          {/* Góc Dưới-Phải (SE) */}
                          <div
                            onPointerDown={handleResizeStart}
                            className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow-md cursor-nwse-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                            title="Kéo góc để chỉnh kích cỡ chữ"
                          />
                          {/* Cạnh Trái (W) */}
                          <div
                            onPointerDown={handleResizeStart}
                            className="absolute top-1/2 -left-2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-blue-500 shadow-md cursor-ew-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                            title="Kéo cạnh để chỉnh kích cỡ chữ"
                          />
                          {/* Cạnh Phải (E) */}
                          <div
                            onPointerDown={handleResizeStart}
                            className="absolute top-1/2 -right-2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-blue-500 shadow-md cursor-ew-resize hover:scale-125 active:scale-110 transition-transform touch-none z-40"
                            title="Kéo cạnh để chỉnh kích cỡ chữ"
                          />

                          {/* Badge kích cỡ phần trăm */}
                          <div className="absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-blue-600/95 text-white text-[10px] font-bold shadow-lg pointer-events-none whitespace-nowrap z-40 flex items-center gap-1">
                            <span>Cỡ chữ:</span>
                            <span>{Math.round(textScale * 100)}%</span>
                          </div>

                          <p 
                            className="font-bold break-words drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] leading-snug pointer-events-none transition-[font-size] duration-75"
                            style={{
                              fontSize: `${Math.round(24 * textScale)}px`,
                              lineHeight: 1.25,
                            }}
                          >
                            {overlayText}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 3. DANH SÁCH STICKERS & ICONS TRÊN CANVAS (Kéo thả, chỉnh cỡ, xoá) */}
                {stickers.map((stk) => {
                  const isSelected = activeStickerId === stk.id;
                  return (
                    <div
                      key={stk.id}
                      onPointerDown={(e) => handleStickerDragStart(stk.id, e)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveStickerId(stk.id);
                      }}
                      style={{
                        left: `${stk.x}%`,
                        top: `${stk.y}%`,
                        transform: `translate(-50%, -50%) scale(${stk.scale || 1})`,
                      }}
                      className={`absolute z-40 cursor-grab active:cursor-grabbing select-none touch-none group/stk transition-transform ${
                        isSelected ? 'ring-2 ring-blue-400 ring-offset-2 ring-offset-black/50 rounded-2xl' : ''
                      }`}
                      title="Kéo thả hoặc chạm để điều chỉnh sticker"
                    >
                      {/* Nút Phóng to / Thu nhỏ / Đổi kiểu / Xóa khi đang active */}
                      {isSelected && (
                        <div className="absolute -top-9 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-black/90 backdrop-blur-md px-2 py-0.5 rounded-full border border-white/25 shadow-xl z-50">
                          {stk.widgetType === 'time' && (
                            <button
                              type="button"
                              onClick={(e) => handleCycleTimeStyle(stk.id, e)}
                              className="text-[10px] text-amber-300 hover:text-white px-1.5 py-0.5 rounded font-bold transition cursor-pointer"
                              title="Đổi kiểu đồng hồ"
                            >
                              Đổi kiểu
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => handleScaleSticker(stk.id, -0.2, e)}
                            className="w-5 h-5 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center text-xs font-bold transition cursor-pointer"
                            title="Thu nhỏ"
                          >
                            -
                          </button>
                          <span className="text-[10px] text-white/90 font-medium px-1">
                            {Math.round((stk.scale || 1) * 100)}%
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleScaleSticker(stk.id, 0.2, e)}
                            className="w-5 h-5 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center text-xs font-bold transition cursor-pointer"
                            title="Phóng to"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleRemoveSticker(stk.id, e)}
                            className="w-5 h-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center text-xs ml-1 transition cursor-pointer font-bold"
                            title="Xóa sticker này"
                          >
                            ×
                          </button>
                        </div>
                      )}

                      {/* Nội dung Sticker: Emoji native hoặc Interactive Widgets */}
                      {stk.type === 'emoji' && (
                        <span className="text-5xl select-none filter drop-shadow-[0_4px_8px_rgba(0,0,0,0.5)] leading-none inline-block hover:scale-105 transition-transform">
                          {stk.content}
                        </span>
                      )}

                      {stk.type === 'widget' && (
                        <>
                          {/* Vị trí (Location) */}
                          {stk.widgetType === 'location' && (
                            <div className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/95 dark:bg-black/85 backdrop-blur-md shadow-2xl text-slate-900 dark:text-white font-extrabold text-xs tracking-wide border border-black/10 dark:border-white/20 select-none">
                              <MapPin className="w-3.5 h-3.5 text-rose-500 fill-rose-500 shrink-0" />
                              <span>{stk.text}</span>
                            </div>
                          )}

                          {/* Giờ số (Time) - Hỗ trợ 4 kiểu hiển thị */}
                          {stk.widgetType === 'time' && (
                            <>
                              {(!stk.timeStyle || stk.timeStyle === 'digital') && (
                                <div className="px-3 py-1 font-black text-3xl sm:text-4xl text-white tracking-widest drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)] select-none">
                                  {stk.timeText || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </div>
                              )}
                              {stk.timeStyle === 'badge' && (
                                <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-2xl bg-black/75 dark:bg-black/90 backdrop-blur-md text-white font-black text-sm tracking-wide border border-white/30 shadow-2xl select-none">
                                  <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                                  <span>{stk.timeText || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                </div>
                              )}
                              {stk.timeStyle === 'neon' && (
                                <div className="px-4 py-1.5 rounded-2xl bg-gradient-to-r from-pink-500 to-purple-600 text-white font-black text-xl tracking-wider shadow-[0_0_20px_rgba(236,72,153,0.8)] border border-white/40 select-none">
                                  {stk.timeText || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </div>
                              )}
                              {stk.timeStyle === 'date_time' && (
                                <div className="px-3.5 py-1.5 rounded-2xl bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white font-black text-xs text-center shadow-2xl border border-slate-200 dark:border-slate-700 select-none">
                                  <div className="text-sm font-black">{stk.timeText || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                                  <div className="text-[10px] text-pink-600 dark:text-pink-400 font-extrabold uppercase mt-0.5">{new Date().toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' })}</div>
                                </div>
                              )}
                            </>
                          )}

                          {/* Nhắc tên (Mention) */}
                          {stk.widgetType === 'mention' && (
                            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 text-white font-extrabold text-xs shadow-xl border border-white/30 tracking-wide select-none">
                              {stk.avatar ? (
                                <img src={stk.avatar} alt={stk.name} className="w-4 h-4 rounded-full object-cover border border-white/50 shrink-0" />
                              ) : (
                                <AtSign className="w-3.5 h-3.5 text-white shrink-0" />
                              )}
                              <span>{stk.text?.replace(/^@/, '') || 'banbe'}</span>
                            </div>
                          )}

                          {/* Thăm dò ý kiến (Poll) - Cho phép sửa trực tiếp */}
                          {stk.widgetType === 'poll' && (
                            <div className="w-56 p-3 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md text-slate-900 dark:text-white shadow-2xl border border-black/10 dark:border-white/20 select-none text-center">
                              <input
                                type="text"
                                value={stk.question || ''}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => handleEditStickerText(stk.id, 'question', e.target.value)}
                                placeholder="Đặt câu hỏi bình chọn..."
                                className="w-full text-center font-extrabold text-xs mb-2 bg-transparent border-b border-dashed border-slate-300 dark:border-slate-700 focus:outline-none focus:border-pink-500"
                              />
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={stk.optionA || ''}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => handleEditStickerText(stk.id, 'optionA', e.target.value)}
                                  className="py-1.5 px-1 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-bold text-xs text-center focus:outline-none"
                                />
                                <input
                                  type="text"
                                  value={stk.optionB || ''}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => handleEditStickerText(stk.id, 'optionB', e.target.value)}
                                  className="py-1.5 px-1 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-bold text-xs text-center focus:outline-none"
                                />
                              </div>
                            </div>
                          )}

                          {/* Hộp câu hỏi (Question) - Cho phép sửa prompt */}
                          {stk.widgetType === 'question' && (
                            <div className="w-56 p-3 rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-100 select-none text-center">
                              <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-600 mb-1.5">
                                <MessageCircle className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                <input
                                  type="text"
                                  value={stk.prompt || ''}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => handleEditStickerText(stk.id, 'prompt', e.target.value)}
                                  placeholder="Hỏi tôi bất cứ điều gì..."
                                  className="w-full text-center font-bold text-xs bg-transparent border-b border-dashed border-slate-300 focus:outline-none focus:border-purple-500"
                                />
                              </div>
                              <div className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-400 text-xs font-medium">
                                Nhập câu trả lời...
                              </div>
                            </div>
                          )}

                          {/* Thanh trượt cảm xúc (Slider) */}
                          {stk.widgetType === 'slider' && (
                            <div className="w-52 p-3 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl border border-black/10 dark:border-white/20 select-none text-center">
                              <div className="relative h-2 bg-slate-200 dark:bg-slate-700 rounded-full my-2">
                                <div className="absolute left-3/4 -top-3 text-2xl -translate-x-1/2">
                                  {stk.emoji || '🔥'}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Đếm ngược (Countdown) */}
                          {stk.widgetType === 'countdown' && (
                            <div className="w-52 p-3 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-2xl border border-white/30 select-none text-center">
                              <p className="font-extrabold text-[11px] tracking-wider mb-1">{stk.title || 'ĐẾM NGƯỢC'}</p>
                              <div className="font-black text-lg tracking-widest bg-black/20 rounded-xl py-1">
                                {stk.timeText || '03 : 12 : 45'}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}

                {/* 4. HIỂN THỊ ÂM NHẠC TRÊN CANVAS THEO STYLE (Badge, Lyrics, Album Card, Hidden) */}
                {selectedMusic && (
                  <>
                    {/* Trạng thái Ẩn Sticker: Hiện nhãn mờ trong editor để người tạo biết nhạc vẫn chạy */}
                    {(!musicShowSticker || musicDisplayMode === 'hidden') && (
                      <div
                        onPointerDown={handleMusicDragStart}
                        style={{
                          left: `${musicPos.x}%`,
                          top: `${musicPos.y}%`,
                          transform: `translate(-50%, -50%) scale(${musicScale})`,
                        }}
                        className="absolute z-40 cursor-grab active:cursor-grabbing select-none touch-none"
                        title="Nhạc sẽ phát nhưng sticker được ẩn trên story"
                      >
                        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white/80 text-[11px] font-medium shadow-lg">
                          <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                          <span>Ẩn sticker • {selectedMusic.title}</span>
                        </div>
                      </div>
                    )}

                    {/* Style 1: Chạy chữ Lyric (Karaoke / Typewriter) - KHÔNG KHUNG, CHỈ CẦN CHỮ CHẠY */}
                    {musicShowSticker && musicDisplayMode === 'lyrics' && (
                      <div
                        onPointerDown={handleMusicDragStart}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveStickerId('music');
                        }}
                        style={{
                          left: `${musicPos.x}%`,
                          top: `${musicPos.y}%`,
                          transform: `translate(-50%, -50%) scale(${musicScale})`,
                        }}
                        className={`absolute z-40 cursor-grab active:cursor-grabbing select-none touch-none w-[92%] max-w-[360px] text-center group/lyrics ${
                          activeStickerId === 'music' ? 'ring-2 ring-purple-400 ring-offset-2 ring-offset-black/50 rounded-2xl p-2' : ''
                        }`}
                        title="Kéo thả hoặc chạm để điều chỉnh kích thước / kiểu nhãn"
                      >
                        {/* Floating Toolbar khi chọn Nhạc */}
                        {activeStickerId === 'music' && (
                          <div className="absolute -top-10 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/90 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/20 shadow-2xl z-50 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMusicScale((s) => Math.max(0.5, Number((s - 0.1).toFixed(1))));
                              }}
                              className="w-5 h-5 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center text-xs font-bold transition cursor-pointer"
                              title="Thu nhỏ nhãn nhạc"
                            >
                              -
                            </button>
                            <span className="text-[11px] text-white font-bold px-1">
                              {Math.round(musicScale * 100)}%
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMusicScale((s) => Math.min(2.5, Number((s + 0.1).toFixed(1))));
                              }}
                              className="w-5 h-5 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center text-xs font-bold transition cursor-pointer"
                              title="Phóng to nhãn nhạc"
                            >
                              +
                            </button>
                            <div className="w-px h-3.5 bg-white/30 mx-0.5" />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const modes = ['lyrics', 'badge', 'card'];
                                const nextMode = modes[(modes.indexOf(musicDisplayMode) + 1) % modes.length];
                                setMusicDisplayMode(nextMode);
                              }}
                              className="text-[10px] text-purple-300 hover:text-white px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 font-medium transition cursor-pointer"
                              title="Đổi kiểu hiển thị"
                            >
                              Đổi kiểu
                            </button>
                          </div>
                        )}

                        {/* Tên bài hát & ca sĩ nhỏ tinh tế (không khung) */}
                        <div className="flex items-center justify-center gap-1.5 text-xs text-white/80 font-bold mb-2 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                          <Music className="w-3.5 h-3.5 text-pink-400 animate-spin" style={{ animationDuration: '4s' }} />
                          <span className="truncate max-w-[200px]">{selectedMusic.title} • {selectedMusic.artist}</span>
                        </div>

                        {/* Lời bài hát CHẠY TRỰC TIẾP TRÊN MÀN HÌNH - KHÔNG KHUNG BẢO VỆ */}
                        <div className="space-y-2">
                          {musicLyrics && musicLyrics.length > 0 ? (
                            musicLyrics.slice(0, 3).map((line, idx) => (
                              <p
                                key={idx}
                                className={`font-black tracking-wide leading-tight drop-shadow-[0_4px_16px_rgba(0,0,0,0.95)] transition-all ${
                                  idx === 0 
                                    ? 'text-2xl sm:text-3xl text-white scale-102 drop-shadow-[0_4px_20px_rgba(0,0,0,1)]' 
                                    : 'text-sm sm:text-base text-white/50'
                                }`}
                              >
                                {line}
                              </p>
                            ))
                          ) : (
                            <p className="text-2xl font-black text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.95)]">
                              {selectedMusic.title}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Style 2: Bìa Album Card (Spotify/Instagram style) */}
                    {musicShowSticker && musicDisplayMode === 'card' && (
                      <div
                        onPointerDown={handleMusicDragStart}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveStickerId('music');
                        }}
                        style={{
                          left: `${musicPos.x}%`,
                          top: `${musicPos.y}%`,
                          transform: `translate(-50%, -50%) scale(${musicScale})`,
                        }}
                        className={`absolute z-40 cursor-grab active:cursor-grabbing select-none touch-none group/card ${
                          activeStickerId === 'music' ? 'ring-2 ring-purple-400 ring-offset-2 ring-offset-black/50 rounded-2xl' : ''
                        }`}
                        title="Kéo thả hoặc chạm để điều chỉnh thẻ nhạc"
                      >
                        {/* Floating Toolbar khi chọn Nhạc */}
                        {activeStickerId === 'music' && (
                          <div className="absolute -top-10 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/90 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/20 shadow-2xl z-50 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMusicScale((s) => Math.max(0.5, Number((s - 0.1).toFixed(1))));
                              }}
                              className="w-5 h-5 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center text-xs font-bold transition cursor-pointer"
                              title="Thu nhỏ nhãn nhạc"
                            >
                              -
                            </button>
                            <span className="text-[11px] text-white font-bold px-1">
                              {Math.round(musicScale * 100)}%
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMusicScale((s) => Math.min(2.5, Number((s + 0.1).toFixed(1))));
                              }}
                              className="w-5 h-5 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center text-xs font-bold transition cursor-pointer"
                              title="Phóng to nhãn nhạc"
                            >
                              +
                            </button>
                            <div className="w-px h-3.5 bg-white/30 mx-0.5" />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const modes = ['lyrics', 'badge', 'card'];
                                const nextMode = modes[(modes.indexOf(musicDisplayMode) + 1) % modes.length];
                                setMusicDisplayMode(nextMode);
                              }}
                              className="text-[10px] text-purple-300 hover:text-white px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 font-medium transition cursor-pointer"
                              title="Đổi kiểu hiển thị"
                            >
                              Đổi kiểu
                            </button>
                          </div>
                        )}

                        <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-black/75 backdrop-blur-xl border border-white/25 shadow-2xl text-white w-64 group-hover/card:scale-102 transition-transform">
                          <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 shadow-md bg-purple-700">
                            <img src={selectedMusic.coverUrl} alt={selectedMusic.title} className="w-full h-full object-cover" />
                            <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                              <Music className="w-4 h-4 text-white drop-shadow" />
                            </div>
                          </div>
                          <div className="min-w-0 pr-1 flex-1">
                            <p className="text-xs font-bold text-white truncate drop-shadow-sm">
                              {selectedMusic.title}
                            </p>
                            <p className="text-[11px] text-white/80 truncate">
                              {selectedMusic.artist}
                            </p>
                            <div className="flex items-center gap-1.5 mt-1 text-[9px] text-purple-300 font-medium">
                              <span>0:{String(musicStartTime).padStart(2, '0')}</span>
                              <div className="flex-1 h-1 bg-white/20 rounded-full overflow-hidden">
                                <div className="h-full bg-gradient-to-r from-purple-400 to-pink-400 rounded-full w-2/3 animate-pulse" />
                              </div>
                              <span>0:{musicDuration}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Style 3: Huy hiệu Đĩa quay kinh điển (Badge pill) */}
                    {musicShowSticker && musicDisplayMode === 'badge' && (
                      <div
                        onPointerDown={handleMusicDragStart}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveStickerId('music');
                        }}
                        style={{
                          left: `${musicPos.x}%`,
                          top: `${musicPos.y}%`,
                          transform: `translate(-50%, -50%) scale(${musicScale})`,
                        }}
                        className={`absolute z-40 cursor-grab active:cursor-grabbing select-none touch-none group/music ${
                          activeStickerId === 'music' ? 'ring-2 ring-purple-400 ring-offset-2 ring-offset-black/50 rounded-full' : ''
                        }`}
                        title="Kéo thả hoặc chạm để điều chỉnh nhãn bài hát"
                      >
                        {/* Floating Toolbar khi chọn Nhạc */}
                        {activeStickerId === 'music' && (
                          <div className="absolute -top-10 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/90 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/20 shadow-2xl z-50 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMusicScale((s) => Math.max(0.5, Number((s - 0.1).toFixed(1))));
                              }}
                              className="w-5 h-5 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center text-xs font-bold transition cursor-pointer"
                              title="Thu nhỏ nhãn nhạc"
                            >
                              -
                            </button>
                            <span className="text-[11px] text-white font-bold px-1">
                              {Math.round(musicScale * 100)}%
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMusicScale((s) => Math.min(2.5, Number((s + 0.1).toFixed(1))));
                              }}
                              className="w-5 h-5 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center text-xs font-bold transition cursor-pointer"
                              title="Phóng to nhãn nhạc"
                            >
                              +
                            </button>
                            <div className="w-px h-3.5 bg-white/30 mx-0.5" />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const modes = ['lyrics', 'badge', 'card'];
                                const nextMode = modes[(modes.indexOf(musicDisplayMode) + 1) % modes.length];
                                setMusicDisplayMode(nextMode);
                              }}
                              className="text-[10px] text-purple-300 hover:text-white px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 font-medium transition cursor-pointer"
                              title="Đổi kiểu hiển thị"
                            >
                              Đổi kiểu
                            </button>
                          </div>
                        )}

                        <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-black/65 backdrop-blur-md border border-white/25 shadow-2xl text-white group-hover/music:scale-105 transition-transform">
                          <div className="relative w-6 h-6 rounded-full overflow-hidden bg-purple-600 shrink-0 border border-white/40 shadow-xs flex items-center justify-center">
                            <img src={selectedMusic.coverUrl} alt={selectedMusic.title} className="w-full h-full object-cover animate-spin" style={{ animationDuration: '4s' }} />
                            <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                              <Music className="w-2.5 h-2.5 text-white" />
                            </div>
                          </div>
                          <div className="min-w-0 pr-1">
                            <p className="text-[11px] font-bold truncate max-w-[130px] leading-tight drop-shadow-xs">
                              {selectedMusic.title}
                            </p>
                            <div className="flex items-center gap-1.5 text-[9px] text-white/80 leading-tight">
                              <span className="truncate max-w-[90px]">{selectedMusic.artist}</span>
                              <div className="flex items-end gap-0.5 h-2">
                                <span className="w-0.5 h-full bg-purple-400 rounded-full animate-pulse" />
                                <span className="w-0.5 h-1.5 bg-purple-300 rounded-full animate-pulse" style={{ animationDelay: '0.2s' }} />
                                <span className="w-0.5 h-1 bg-purple-200 rounded-full animate-pulse" style={{ animationDelay: '0.4s' }} />
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* THANH ĐIỀU KHIỂN PHÓNG TO & XOAY ẢNH DƯỚI KHUNG PREVIEW */}
              {mode === 'media' && (
                <div className="mt-4 flex items-center gap-4 px-4 py-2 bg-white/10 backdrop-blur-md rounded-2xl border border-white/10 text-white z-20 animate-fade-in">
                  {/* Cụm Zoom Slider */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setZoomLevel((z) => Math.max(0.5, parseFloat((z - 0.1).toFixed(2))))}
                      className="p-1 rounded-full hover:bg-white/10 transition cursor-pointer"
                      title="Thu nhỏ"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    
                    <input
                      type="range"
                      min="0.5"
                      max="2.5"
                      step="0.05"
                      value={zoomLevel}
                      onChange={(e) => setZoomLevel(parseFloat(e.target.value))}
                      className="w-28 sm:w-36 h-1.5 bg-white/30 rounded-lg appearance-none cursor-pointer accent-blue-500"
                    />

                    <button
                      type="button"
                      onClick={() => setZoomLevel((z) => Math.min(2.5, parseFloat((z + 0.1).toFixed(2))))}
                      className="p-1 rounded-full hover:bg-white/10 transition cursor-pointer"
                      title="Phóng to"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="w-px h-5 bg-white/20" />

                  {/* Nút Xoay ảnh 90 độ */}
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/15 hover:bg-white/25 transition text-xs font-semibold cursor-pointer"
                    title="Xoay 90 độ"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Xoay</span>
                  </button>
                </div>
              )}

            </div>

          </div>

        </div>
      )}

      {/* MODAL KHO ÂM NHẠC CHO TIN (FACEBOOK & INSTAGRAM MUSIC PICKER) */}
      {showMusicPicker && (
        <div 
          className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md animate-fade-in"
          onClick={() => {
            if (previewAudioRef.current) previewAudioRef.current.pause();
            setPreviewingSongId(null);
            setShowMusicPicker(false);
          }}
        >
          <div 
            className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 dark:border-slate-800 flex flex-col max-h-[85vh] animate-scale-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 to-pink-600 flex items-center justify-center text-white shadow-xs">
                  <Music className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Kho Âm Nhạc Story</h3>
                  <p className="text-[11px] text-slate-400">Tìm kiếm bài hát & âm thanh không giới hạn</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {selectedMusic && (
                  <button
                    type="button"
                    onClick={handleRemoveSong}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                  >
                    Gỡ nhạc
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (previewAudioRef.current) previewAudioRef.current.pause();
                    setPreviewingSongId(null);
                    setShowMusicPicker(false);
                  }}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Tìm kiếm bài hát */}
            <div className="p-3 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-850">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={musicSearchQuery}
                  onChange={(e) => setMusicSearchQuery(e.target.value)}
                  placeholder="Tìm bài hát, nghệ sĩ (Sơn Tùng, Vũ, Taylor Swift, Lofi...)"
                  className="w-full pl-8 pr-8 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/30"
                />
                {musicSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setMusicSearchQuery('')}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Bộ lọc thể loại nhanh phong cách Instagram */}
            <div className="flex items-center gap-1.5 px-3 py-2 overflow-x-auto border-b border-slate-100 dark:border-slate-800 scrollbar-none bg-slate-50/30 dark:bg-slate-850/30">
              {MUSIC_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedMusicCategory(cat.id);
                    setMusicSearchQuery('');
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] whitespace-nowrap transition cursor-pointer ${
                    selectedMusicCategory === cat.id && !musicSearchQuery.trim()
                      ? 'bg-purple-600 text-white font-bold shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Danh sách bài hát */}
            <div className="p-2 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 flex-1">
              {isLoadingMusic ? (
                <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-purple-600" />
                  <span className="text-xs">Đang tìm giai điệu âm nhạc...</span>
                </div>
              ) : musicList.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">
                  Không tìm thấy bài hát nào phù hợp. Vui lòng thử từ khóa khác!
                </div>
              ) : (
                musicList.map((song) => {
                  const isPlaying = previewingSongId === song.id;
                  const isCurrentSelected = selectedMusic?.id === song.id;

                  return (
                    <div 
                      key={song.id}
                      className={`p-2.5 rounded-2xl flex items-center justify-between gap-3 transition ${
                        isCurrentSelected ? 'bg-purple-50/70 dark:bg-purple-950/30' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 shadow-xs group bg-slate-200 dark:bg-slate-800">
                          <img src={song.coverUrl} alt={song.title} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={(e) => handleTogglePreviewMusic(song, e)}
                            className="absolute inset-0 bg-black/40 hover:bg-black/60 flex items-center justify-center text-white transition cursor-pointer"
                            title={isPlaying ? "Dừng nghe thử" : "Nghe thử"}
                          >
                            {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white translate-x-0.5" />}
                          </button>
                        </div>

                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {song.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {song.artist}
                          </p>
                          <span className="inline-block mt-0.5 px-2 py-0.2 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                            {song.category} • 0:30
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSelectSong(song)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                          isCurrentSelected 
                            ? 'bg-purple-600 text-white shadow-xs' 
                            : 'bg-slate-100 dark:bg-slate-800 hover:bg-purple-600 hover:text-white text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {isCurrentSelected ? 'Đang chọn' : 'Chọn'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL CHỌN NHÃN DÁN (STICKERS & ICONS PICKER) */}
      {showStickerPicker && (
        <div 
          onClick={() => setShowStickerPicker(false)}
          className="fixed inset-0 z-60 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[80vh] animate-scale-up"
          >
            {/* Header phong cách Stories */}
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-purple-500 to-pink-500 text-white flex items-center justify-center shadow-md">
                  <Smile className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                    Nhãn dán & Tiện ích Story
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tiện ích tương tác trực quan cho tin của bạn
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowStickerPicker(false);
                  setStickerSearchQuery('');
                }}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Thanh tìm kiếm nhanh */}
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={stickerSearchQuery}
                  onChange={(e) => setStickerSearchQuery(e.target.value)}
                  placeholder="Tìm nhãn dán, vị trí, biểu cảm..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-pink-500"
                />
              </div>
            </div>

            {/* Danh mục tab */}
            {!stickerSearchQuery.trim() && (
              <div className="p-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 bg-slate-50/50 dark:bg-slate-800/20">
                {STICKER_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedStickerCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      selectedStickerCategory === cat.id
                        ? 'bg-pink-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            )}

            {/* Nội dung danh sách stickers */}
            <div className="p-4 overflow-y-auto flex-1 min-h-[320px]">
              {/* Chế độ tìm kiếm */}
              {stickerSearchQuery.trim() ? (
                (() => {
                  const q = stickerSearchQuery.toLowerCase();
                  const filtered = STORY_STICKERS.filter(
                    (s) =>
                      s.label?.toLowerCase().includes(q) ||
                      s.text?.toLowerCase().includes(q) ||
                      s.prompt?.toLowerCase().includes(q) ||
                      s.question?.toLowerCase().includes(q) ||
                      s.content?.toLowerCase().includes(q)
                  );
                  if (filtered.length === 0) {
                    return (
                      <div className="py-12 text-center text-slate-400 text-xs">
                        Không tìm thấy nhãn dán nào phù hợp với "{stickerSearchQuery}".
                      </div>
                    );
                  }
                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {filtered.map((stk) => (
                        <button
                          key={stk.id}
                          type="button"
                          onClick={() => handleAddSticker(stk)}
                          className="p-3 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-pink-500 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-pink-50/40 dark:hover:bg-pink-950/20 transition flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer group"
                        >
                          {stk.type === 'emoji' ? (
                            <span className="text-3xl group-hover:scale-110 transition-transform">{stk.content}</span>
                          ) : (
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{stk.label}</span>
                          )}
                          <span className="text-[10px] text-slate-500 truncate max-w-full">{stk.label || stk.text}</span>
                        </button>
                      ))}
                    </div>
                  );
                })()
              ) : (
                <>
                  {/* Tab 1: Tiện ích tương tác (Widgets) */}
                  {selectedStickerCategory === 'widgets' && (
                    <div className="space-y-3">
                      {/* Tiện ích Vị trí GPS & Tùy chỉnh */}
                      <div className="p-3 bg-slate-100 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                            <MapPin className="w-4 h-4 text-pink-600" />
                            Định vị & Check-in
                          </span>
                          <button
                            type="button"
                            disabled={isLocating}
                            onClick={handleGetLiveLocation}
                            className="px-2.5 py-1 text-[11px] font-bold bg-pink-600 hover:bg-pink-700 text-white rounded-xl transition flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          >
                            <Navigation className={`w-3 h-3 ${isLocating ? 'animate-spin' : ''}`} />
                            {isLocating ? 'Đang lấy vị trí...' : '📍 Lấy vị trí GPS'}
                          </button>
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={customLocationText}
                            onChange={(e) => setCustomLocationText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddCustomLocation();
                              }
                            }}
                            placeholder="Nhập tên địa điểm check-in tùy ý..."
                            className="flex-1 px-3 py-1.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-pink-500"
                          />
                          <button
                            type="button"
                            onClick={handleAddCustomLocation}
                            className="px-3 py-1.5 text-xs font-bold bg-slate-900 dark:bg-slate-700 text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                          >
                            Thêm
                          </button>
                        </div>
                      </div>

                      {/* Danh sách các widget tiện ích */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {STORY_STICKERS.filter((s) => s.category === 'widgets' && !s.isCurrentLocation).map((stk) => (
                          <button
                            key={stk.id}
                            type="button"
                            onClick={() => handleAddSticker(stk)}
                            className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 hover:border-pink-500 bg-slate-50/80 dark:bg-slate-800/60 hover:bg-pink-50/50 dark:hover:bg-pink-950/20 transition-all flex items-center justify-between text-left cursor-pointer group shadow-xs hover:shadow-md"
                          >
                            <div className="min-w-0 pr-2">
                              <p className="font-extrabold text-xs text-slate-900 dark:text-white group-hover:text-pink-600 dark:group-hover:text-pink-400 transition-colors">
                                {stk.label}
                              </p>
                              <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                                {stk.widgetType === 'location'
                                  ? 'Định vị địa điểm check-in'
                                  : stk.widgetType === 'time'
                                  ? 'Đồng hồ số (click đổi kiểu)'
                                  : stk.widgetType === 'mention'
                                  ? 'Gắn thẻ bạn bè (thông báo & tin nhắn)'
                                  : stk.widgetType === 'poll'
                                  ? 'Bình chọn Có / Không tương tác thật'
                                  : stk.widgetType === 'question'
                                  ? 'Hỏi đáp (người xem gửi câu trả lời)'
                                  : stk.widgetType === 'slider'
                                  ? 'Thanh kéo thả mức độ cảm xúc'
                                  : 'Đồng hồ đếm ngược sự kiện'}
                              </p>
                            </div>
                            <span className="w-7 h-7 rounded-full bg-white dark:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shadow-xs shrink-0 group-hover:scale-110 transition">
                              +
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Tab 2: Emojis biểu cảm chuẩn Native */}
                  {selectedStickerCategory === 'emojis' && (
                    <div className="grid grid-cols-5 sm:grid-cols-6 gap-3">
                      {STORY_STICKERS.filter((s) => s.category === 'emojis').map((stk) => (
                        <button
                          key={stk.id}
                          type="button"
                          onClick={() => handleAddSticker(stk)}
                          className="h-14 flex items-center justify-center rounded-2xl hover:bg-pink-50 dark:hover:bg-pink-950/30 hover:scale-120 active:scale-95 transition-all text-3xl select-none cursor-pointer"
                          title={stk.label}
                        >
                          {stk.content}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Tab 3: Aesthetic & Khoảnh khắc */}
                  {selectedStickerCategory === 'aesthetic' && (
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-3">
                      {STORY_STICKERS.filter((s) => s.category === 'aesthetic').map((stk) => (
                        <button
                          key={stk.id}
                          type="button"
                          onClick={() => handleAddSticker(stk)}
                          className="h-14 flex items-center justify-center rounded-2xl hover:bg-pink-50 dark:hover:bg-pink-950/30 hover:scale-120 active:scale-95 transition-all text-3xl select-none cursor-pointer"
                          title={stk.label}
                        >
                          {stk.content}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL GẮN THẺ BẠN BÈ (@ MENTION PICKER) */}
      {showMentionPicker && (
        <div 
          onClick={() => setShowMentionPicker(false)}
          className="fixed inset-0 z-70 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[75vh] animate-scale-up"
          >
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-md">
                  <AtSign className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                    Gắn thẻ bạn bè
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Người được tag sẽ nhận thông báo & tin nhắn
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowMentionPicker(false);
                  setMentionSearchQuery('');
                }}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Ô tìm kiếm bạn bè */}
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={mentionSearchQuery}
                  onChange={(e) => setMentionSearchQuery(e.target.value)}
                  placeholder="Tìm bạn bè theo tên..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Danh sách bạn bè */}
            <div className="p-3 overflow-y-auto flex-1 min-h-[250px] space-y-1">
              {isLoadingFriends ? (
                <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                  <span className="text-xs">Đang tải danh sách bạn bè...</span>
                </div>
              ) : (() => {
                const q = mentionSearchQuery.trim().toLowerCase();
                const filtered = friendsList.filter((f) => {
                  const name = (f.name || f.full_name || f.username || '').toLowerCase();
                  return name.includes(q);
                });

                if (filtered.length === 0) {
                  return (
                    <div className="py-12 text-center text-slate-400 text-xs">
                      {q ? `Không tìm thấy bạn bè nào khớp với "${mentionSearchQuery}".` : 'Bạn chưa có bạn bè nào để gắn thẻ.'}
                    </div>
                  );
                }

                return filtered.map((friend) => {
                  const friendId = friend.id || friend.user_id;
                  const friendName = friend.name || friend.full_name || friend.username || 'Người dùng';
                  const avatar = friend.avatar_url || friend.avatar || DEFAULT_AVATAR;

                  return (
                    <button
                      key={friendId}
                      type="button"
                      onClick={() => handleSelectMentionFriend(friend)}
                      className="w-full p-2.5 rounded-2xl hover:bg-slate-100 dark:hover:bg-slate-800/80 transition flex items-center gap-3 text-left cursor-pointer group"
                    >
                      <img
                        src={avatar}
                        alt={friendName}
                        className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shadow-xs"
                        onError={(e) => { e.currentTarget.src = DEFAULT_AVATAR; }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate">
                          {friendName}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          @{friend.username || friendName.toLowerCase().replace(/\s+/g, '')}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 text-[11px] font-bold text-blue-600 bg-blue-50 dark:bg-blue-950/40 rounded-lg group-hover:bg-blue-600 group-hover:text-white transition">
                        Gắn thẻ
                      </span>
                    </button>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

    </div>,
    document.body
  );
}
