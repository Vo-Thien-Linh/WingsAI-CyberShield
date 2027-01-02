/**
 * Web Audio API Synth Sound Generator for Notifications
 * Không phụ thuộc file ngoài, tương thích mọi trình duyệt và môi trường
 */
export function playNotificationSound() {
  if (typeof window === 'undefined') return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // Nốt chuông 1 (E6 - 1318.5 Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(1318.5, now);
    gain1.gain.setValueAtTime(0.12, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.28);

    // Nốt chuông 2 (A6 - 1760 Hz)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1760, now + 0.08);
    gain2.gain.setValueAtTime(0.15, now + 0.08);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.08);
    osc2.stop(now + 0.42);
    osc2.onended = () => ctx.close?.()?.catch?.(() => {});
  } catch (err) {
    // Không ném lỗi nếu trình duyệt chặn autoplay
  }
}

const RING_INTERVAL_SECONDS = 3;
const RING_COUNT = 12;

/**
 * Chuông cuộc gọi đến, lặp lại tối đa khoảng 36 giây. Trả về hàm dừng chuông.
 * Lên lịch sẵn toàn bộ trên đồng hồ âm thanh để không bị trình duyệt làm chậm khi tab chạy nền.
 */
export function startRingtone() {
  if (typeof window === 'undefined') return () => {};
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return () => {};
  try {
    const ctx = new AudioContext();
    const resume = () => ctx.resume?.()?.catch?.(() => {});
    // Trang vừa tải mà chưa có thao tác nào thì trình duyệt chặn tiếng: chuông sẽ kêu từ lần bấm đầu tiên.
    const gestures = ['pointerdown', 'keydown'];
    if (ctx.state === 'suspended') {
      resume();
      gestures.forEach((name) => document.addEventListener(name, resume));
    }

    for (let ring = 0; ring < RING_COUNT; ring += 1) {
      [[0, 784], [0.2, 988], [0.4, 1175], [0.8, 784], [1, 988], [1.2, 1175]].forEach(([offset, frequency]) => {
        const at = ctx.currentTime + ring * RING_INTERVAL_SECONDS + offset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(frequency, at);
        gain.gain.setValueAtTime(0.18, at);
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(at);
        osc.stop(at + 0.3);
      });
    }

    return () => {
      gestures.forEach((name) => document.removeEventListener(name, resume));
      ctx.close?.()?.catch?.(() => {});
    };
  } catch {
    return () => {};
  }
}
