const CAMERA_OFF_KEY = 'wings:live-camera-off';
const MIC_OFF_KEY = 'wings:live-mic-off';

export function isLiveMicOffRemembered() {
  try {
    return window.sessionStorage.getItem(MIC_OFF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function rememberLiveMicOff(off) {
  try {
    window.sessionStorage.setItem(MIC_OFF_KEY, String(Boolean(off)));
  } catch {
    // Microphone controls still work when browser storage is unavailable.
  }
}

export function isLiveCameraOffRemembered() {
  try {
    return window.sessionStorage.getItem(CAMERA_OFF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function rememberLiveCameraOff(off) {
  try {
    window.sessionStorage.setItem(CAMERA_OFF_KEY, String(Boolean(off)));
  } catch {
    // Livestream controls still work when browser storage is unavailable.
  }
}
