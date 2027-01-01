// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  canViewerOpenEditHistory,
  getCommentPermissionLabel,
  moveArrayItem,
  rotateImageFile90,
} from '../../src/utils/postGroup2Helpers';
import * as apiClient from '../../src/api/client';
import CreatePostCard from '../../src/components/CreatePostCard';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import { viewer, author, post, installBrowserFixtures } from '../helpers/browser-fixtures';

vi.mock('../../src/services/friendService', () => ({
  friendService: {
    getFriendsList: vi.fn().mockResolvedValue([
      { id: 'f-1', username: 'thutrang', full_name: 'Thu Trang' },
      { id: 'f-2', username: 'minhquan', full_name: 'Minh Quân' },
    ]),
  },
}));

describe('postGroup2Helpers full branch coverage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('handles edge cases for moveArrayItem, canViewerOpenEditHistory, and getCommentPermissionLabel', () => {
    expect(moveArrayItem(null, 0, 1)).toEqual([]);
    expect(moveArrayItem(['a', 'b'], 0, 0)).toEqual(['a', 'b']);
    expect(moveArrayItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
    expect(moveArrayItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);

    expect(canViewerOpenEditHistory({ id: 'u1', isAdmin: true }, 'u2')).toBe(true);
    expect(canViewerOpenEditHistory({ id: 'u1' }, 'u2')).toBe(false);
    expect(getCommentPermissionLabel(undefined)).toMatch(/mọi người/i);
  });

  it('rotates an image 90 degrees via canvas and handles canvas/image failures safely', async () => {
    const file = new File(['img-bytes'], 'photo.png', { type: 'image/png' });
    expect(await rotateImageFile90(null)).toBeNull();

    // Case 1: getContext throws -> fallback returns original file
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      if (tag === 'canvas') {
        return {
          getContext: () => { throw new Error('canvas unsupported'); },
        };
      }
      return origCreateElement(tag);
    });
    expect(await rotateImageFile90(file)).toBe(file);

    // Case 2: Happy path with Image onload + canvas.toBlob returning a Blob
    const revokeSpy = vi.fn();
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:rotate-test'),
      revokeObjectURL: revokeSpy,
    });

    class FakeImageSuccess {
      constructor() {
        this.naturalWidth = 200;
        this.naturalHeight = 100;
        this.width = 200;
        this.height = 100;
      }
      set src(_val) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    vi.stubGlobal('Image', FakeImageSuccess);

    const ctxMock = { translate: vi.fn(), rotate: vi.fn(), drawImage: vi.fn() };
    document.createElement.mockImplementation((tag) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ctxMock,
          toBlob: (cb) => cb(new Blob(['rotated'], { type: 'image/png' })),
        };
      }
      return origCreateElement(tag);
    });

    const rotated = await rotateImageFile90(file);
    expect(rotated).toBeInstanceOf(File);
    expect(rotated.name).toBe('photo.png');
    expect(ctxMock.rotate).toHaveBeenCalledWith(Math.PI / 2);
    expect(revokeSpy).toHaveBeenCalledWith('blob:rotate-test');

    // Case 3: toBlob returns null -> returns original file
    document.createElement.mockImplementation((tag) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ctxMock,
          toBlob: (cb) => cb(null),
        };
      }
      return origCreateElement(tag);
    });
    expect(await rotateImageFile90(file)).toBe(file);

    // Case 4: Image fails to load (onerror) -> returns original file
    class FakeImageError {
      set src(_val) {
        setTimeout(() => this.onerror?.(), 0);
      }
    }
    vi.stubGlobal('Image', FakeImageError);
    expect(await rotateImageFile90(file)).toBe(file);
  });
});

describe('api/client Group 1-3 endpoints & video upload XHR progress', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('nexussocial_token', 'test-jwt-token');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('calls fetchPostEditHistory, fetchCommentEditHistory, updatePostCommentPermission, votePostPoll & fetchPostLinkPreview', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { ok: true } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await apiClient.fetchPostEditHistory({ userId: 'u1', postId: 'p1' });
    await apiClient.fetchPostEditHistory({ postId: 'p2' });
    await apiClient.fetchCommentEditHistory({ userId: 'u1', postId: 'p1', commentId: 'c1' });
    await apiClient.fetchCommentEditHistory({ postId: 'p1', commentId: 'c2' });
    await apiClient.updatePostCommentPermission({ userId: 'u1', postId: 'p1', commentPermission: 'friends' });
    await apiClient.updatePostCommentPermission({ postId: 'p1', commentPermission: 'off' });
    await apiClient.votePostPoll({ userId: 'u1', postId: 'p1', optionId: 'opt-1' });
    await apiClient.votePostPoll({ postId: 'p1', optionId: 'opt-2' });
    await apiClient.fetchPostLinkPreview({ userId: 'u1', url: 'https://example.com' });
    await apiClient.fetchPostLinkPreview({ url: 'https://example.org' });

    expect(fetchMock).toHaveBeenCalledTimes(10);
    expect(fetchMock.mock.calls[0][0]).toContain('/api/posts/p1/edit-history');
    expect(fetchMock.mock.calls[2][0]).toContain('/api/posts/p1/comments/c1/edit-history');
    expect(fetchMock.mock.calls[4][0]).toContain('/api/posts/p1/comment-permission');
    expect(fetchMock.mock.calls[6][0]).toContain('/api/posts/p1/poll/vote');
    expect(fetchMock.mock.calls[8][0]).toContain('/api/posts/link-preview');
  });

  it('uploads video via XMLHttpRequest with progress, error status, invalid JSON, and network failure', async () => {
    const file = new File(['video-bytes'], 'clip.mp4', { type: 'video/mp4' });
    let xhrMode = 'success';

    class FakeXHR {
      constructor() {
        this.upload = {};
        this.headers = {};
        this.status = 200;
        this.responseText = '';
      }
      open(method, url) {
        this.method = method;
        this.url = url;
      }
      setRequestHeader(k, v) {
        this.headers[k] = v;
      }
      send() {
        if (xhrMode === 'network-error') {
          this.onerror?.();
          return;
        }
        this.upload.onprogress?.({ lengthComputable: false, loaded: 10, total: 0 });
        this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
        if (xhrMode === 'success') {
          this.status = 200;
          this.responseText = JSON.stringify({ success: true, url: '/uploads/clip.mp4' });
        } else if (xhrMode === 'bad-json') {
          this.status = 500;
          this.responseText = 'not-json';
        } else {
          this.status = 400;
          this.responseText = JSON.stringify({ success: false, error: 'Video quá dài' });
        }
        this.onload?.();
      }
    }
    vi.stubGlobal('XMLHttpRequest', FakeXHR);

    const progressValues = [];
    const res = await apiClient.uploadPostVideo(file, {
      durationSeconds: 12,
      width: 1280,
      height: 720,
      onProgress: (p) => progressValues.push(p),
    });
    expect(res.url).toBe('/uploads/clip.mp4');
    expect(progressValues).toEqual([50, 100]);

    xhrMode = 'api-error';
    await expect(apiClient.uploadPostVideo(file, { onProgress: () => {} })).rejects.toThrow('Video quá dài');

    xhrMode = 'bad-json';
    await expect(apiClient.uploadPostVideo(file, { onProgress: () => {} })).rejects.toThrow('Tải video thất bại');

    xhrMode = 'network-error';
    await expect(apiClient.uploadPostVideo(file, { onProgress: () => {} })).rejects.toThrow('Tải video thất bại');
  });
});

describe('CreatePostCard Group 1-3 interactive controls coverage', () => {
  let failNextImageUpload = false;

  beforeEach(() => {
    localStorage.clear();
    failNextImageUpload = false;
    vi.restoreAllMocks();
    installBrowserFixtures();
    vi.spyOn(URL, 'createObjectURL').mockImplementation((f) => `blob:${f?.name || 'item'}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/posts/link-preview')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              url: 'https://wings.example.com/news',
              title: 'Tin tức WINGS',
              description: 'Mô tả xem trước',
              siteName: 'WINGS',
              image: 'https://wings.example.com/og.png',
            },
          }),
        };
      }
      if (urlStr.endsWith('/api/upload')) {
        if (failNextImageUpload) {
          failNextImageUpload = false;
          return {
            ok: false,
            status: 500,
            json: async () => ({ success: false, error: 'Lỗi tải ảnh xoay' }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, url: '/uploads/test-img.png' }),
        };
      }
      if (urlStr.includes('/api/v1/moderate/image') || urlStr.includes('/api/posts/preview-image')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ category: 'SAFE', confidence: 0.99 }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: {} }),
      };
    }));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('exercises emoji, feeling/location, poll options, schedule presets, link preview dismiss & multi-image ALT/reorder/rotate', async () => {
    render(<CreatePostCard currentUser={viewer} onPostCreated={vi.fn()} />);

    // 1. Emoji picker open, insert, close
    fireEvent.click(screen.getByRole('button', { name: /Emoji/i }));
    const emojiPanel = screen.getByLabelText('Bảng chọn biểu tượng cảm xúc');
    const emojiButtons = emojiPanel.querySelectorAll('button');
    fireEvent.click(emojiButtons[1]); // insert first emoji
    fireEvent.click(screen.getByLabelText('Đóng bảng emoji'));

    // 2. Feeling & location panel: select feeling, type location, clear chips, close
    fireEvent.click(screen.getByRole('button', { name: /Cảm xúc \/ Vị trí/i }));
    const happyBtn = screen.getByRole('button', { name: /Vui vẻ/i });
    fireEvent.click(happyBtn);
    fireEvent.change(screen.getByPlaceholderText(/Check-in địa điểm/i), { target: { value: 'Đà Nẵng' } });
    fireEvent.click(screen.getByLabelText('Đóng cảm xúc và vị trí'));
    expect(screen.getByLabelText('Xóa cảm xúc')).toBeTruthy();
    expect(screen.getByLabelText('Xóa vị trí')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Xóa cảm xúc'));
    fireEvent.click(screen.getByLabelText('Xóa vị trí'));

    // 3. Poll panel: add up to 4 options, remove one, toggle multiple, change duration, close
    fireEvent.click(screen.getByRole('button', { name: /Khảo sát/i }));
    fireEvent.change(screen.getByPlaceholderText(/Câu hỏi khảo sát/i), { target: { value: 'Học gì?' } });
    fireEvent.change(screen.getByPlaceholderText('Lựa chọn 1'), { target: { value: 'React' } });
    fireEvent.change(screen.getByPlaceholderText('Lựa chọn 2'), { target: { value: 'Node' } });
    fireEvent.click(screen.getByRole('button', { name: /Thêm lựa chọn/i }));
    fireEvent.click(screen.getByRole('button', { name: /Thêm lựa chọn/i }));
    expect(screen.getByText('Tối đa 4 lựa chọn')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Xóa lựa chọn 4'));
    fireEvent.click(screen.getByLabelText('Chọn nhiều'));
    fireEvent.change(screen.getByLabelText('Thời hạn khảo sát'), { target: { value: '72' } });
    fireEvent.click(screen.getByLabelText('Đóng tạo khảo sát'));

    // 4. Schedule panel: +1 giờ, Sáng mai 9:00, custom input, cancel chip, close
    fireEvent.click(screen.getByRole('button', { name: /Hẹn giờ/i }));
    fireEvent.click(screen.getByRole('button', { name: '+1 giờ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sáng mai 9:00' }));
    fireEvent.change(screen.getByLabelText('Thời gian hẹn đăng bài'), { target: { value: '2027-02-01T10:00' } });
    fireEvent.click(screen.getByLabelText('Đóng hẹn giờ đăng'));
    fireEvent.click(screen.getByLabelText('Hủy hẹn giờ'));

    // 5. Link preview fetch & dismiss
    const textarea = screen.getByPlaceholderText(/bạn đang nghĩ gì/i);
    fireEvent.change(textarea, { target: { value: 'Đọc ngay https://wings.example.com/news nhé!' } });
    await waitFor(() => expect(screen.getByText('Tin tức WINGS')).toBeTruthy(), { timeout: 2500 });
    fireEvent.click(screen.getByLabelText('Xóa xem trước liên kết'));
    expect(screen.queryByText('Tin tức WINGS')).toBeNull();

    // Clear auto-saved draft button
    if (screen.queryByRole('button', { name: /Xóa nháp/i })) {
      fireEvent.click(screen.getByRole('button', { name: /Xóa nháp/i }));
    }

    // 6. Multi-image selection, ALT text editing, reorder left/right, remove extra, rotate primary
    fireEvent.click(screen.getByRole('button', { name: /Ảnh \/ Media/i }));
    const fileInput = document.querySelector('input[type="file"]');
    const f1 = new File(['1'], 'one.png', { type: 'image/png' });
    const f2 = new File(['2'], 'two.png', { type: 'image/png' });
    const f3 = new File(['3'], 'three.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [f1, f2, f3] } });

    await waitFor(() => expect(screen.getByRole('button', { name: /Mô tả ảnh \(ALT\)/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Mô tả ảnh \(ALT\)/i }));
    fireEvent.change(screen.getByPlaceholderText(/ALT text/i), { target: { value: 'Ảnh chính mô tả' } });
    fireEvent.change(screen.getByPlaceholderText('ALT ảnh 2...'), { target: { value: 'Ảnh phụ 2' } });

    fireEvent.click(screen.getByLabelText('Di chuyển ảnh 2 sang phải'));
    fireEvent.click(screen.getByLabelText('Di chuyển ảnh 3 sang trái'));
    fireEvent.click(screen.getByLabelText('Xóa ảnh 3'));

    // Rotate primary image (success + error)
    await waitFor(() => expect(screen.getByRole('button', { name: /Xoay 90°/i }).disabled).toBe(false));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Xoay 90°/i }));
    });
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/api/upload'), expect.any(Object));

    failNextImageUpload = true;
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Xoay 90°/i }));
    });
    await waitFor(() => expect(screen.getByText('Lỗi tải ảnh xoay')).toBeTruthy());
  });
});

describe('CommunityGroupsView report escalation panel coverage', () => {
  const group = {
    id: '1',
    name: 'Cộng đồng kiểm thử',
    description: 'Nhóm test',
    rules: 'Nội quy',
    privacy: 'public',
    membershipStatus: 'active',
    currentRole: 'owner',
    memberCount: 2,
    postApprovalMode: 'manual',
    isDiscoverable: true,
    ownerId: viewer.id,
  };

  beforeEach(() => {
    installBrowserFixtures();
    vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/groups/1/reports/rep-pending/review') && opts?.method === 'POST') {
        return { ok: true, status: 200, json: async () => ({ success: true, data: { id: 'rep-pending', status: 'escalated' } }) };
      }
      if (urlStr.includes('/api/groups/1/reports')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: [
              { id: 'rep-pending', status: 'pending', targetType: 'comment', targetContent: 'Bình luận vi phạm', reason: 'toxic', details: 'Ngôn từ thô tục', reporterName: 'An' },
              { id: 'rep-escalated', status: 'escalated', targetType: 'post', targetContent: 'Bài đã chuyển', reason: 'harassment', reporterName: 'Bình', escalatedByName: 'Quản trị nhóm', escalationNote: 'Cần Admin tổng xem xét' },
              { id: 'rep-done', status: 'resolved_violation', targetType: 'post', targetContent: 'Bài đã xử lý', reason: 'spam', reporterName: 'Chi', systemAdminNotes: 'Đã khóa bài' },
            ],
          }),
        };
      }
      if (urlStr.includes('/api/groups/1/posts')) {
        return { ok: true, status: 200, json: async () => ({ success: true, data: [{ ...post, id: '101', groupId: '1', status: 'approved' }] }) };
      }
      if (urlStr.includes('/api/groups/1/members')) {
        return { ok: true, status: 200, json: async () => ({ success: true, data: [{ ...viewer, role: 'owner' }, { ...author, role: 'member' }] }) };
      }
      if (urlStr.includes('/api/groups/1/')) {
        return { ok: true, status: 200, json: async () => ({ success: true, data: [] }) };
      }
      if (urlStr.includes('/api/groups/1')) {
        return { ok: true, status: 200, json: async () => ({ success: true, data: group }) };
      }
      return { ok: true, status: 200, json: async () => ({ success: true, data: [group] }) };
    }));
    vi.spyOn(window, 'prompt').mockReturnValue('Vượt thẩm quyền nhóm');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('escalates a pending group report with a note and displays escalated & resolved report cards', async () => {
    render(<CommunityGroupsView currentUser={viewer} initialGroupRequest={{ groupId: '1', requestId: 'esc-1' }} />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^Báo cáo nhóm/ })).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /^Báo cáo nhóm/ }));
    expect(screen.getByText(/Cần Admin tổng xem xét/)).toBeTruthy();
    expect(screen.getByText(/Đã khóa bài/)).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Chuyển Admin tổng' }));
    });
    expect(window.prompt).toHaveBeenCalled();
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/reports/rep-pending/review'),
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('Vượt thẩm quyền nhóm'),
      })
    );
  });
});
