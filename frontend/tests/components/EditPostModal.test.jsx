// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EditPostModal from '../../src/components/EditPostModal';

beforeEach(() => {
  if (!URL.createObjectURL) {
    URL.createObjectURL = vi.fn(() => 'blob:mock-preview-url');
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('EditPostModal — Real React Component Tests', () => {
  const basePost = {
    id: 'post-42',
    content: 'Nội dung gốc',
    image: 'https://cdn.example.com/old.jpg',
    privacy: 'public',
  };

  test('renders through React Portal into document.body with fixed viewport overlay', () => {
    const { container } = render(
      <EditPostModal
        isOpen={true}
        post={basePost}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    );

    expect(container.innerHTML).toBe('');
    expect(screen.getByText('Chỉnh sửa bài viết')).toBeTruthy();
    const overlay = document.body.querySelector('.fixed.inset-0');
    expect(overlay).not.toBeNull();
    expect(overlay.className).toContain('z-[100]');
  });

  test('validates empty content and prevents calling onSave', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();

    render(
      <EditPostModal
        isOpen={true}
        post={{ ...basePost, image: '' }}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    const textarea = screen.getByPlaceholderText('Nội dung bài viết');
    await user.clear(textarea);
    await user.click(screen.getByRole('button', { name: /^Lưu$/i }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Nội dung không được để trống')).toBeTruthy();
  });

  test('submits trimmed content, updated privacy, and newly uploaded imageUrl', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue({ success: true });
    const uploadImageFn = vi.fn().mockResolvedValue({
      url: 'https://cdn.example.com/new-photo.png',
      cleanupToken: 'tok-123',
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:new-preview');

    render(
      <EditPostModal
        isOpen={true}
        post={basePost}
        onClose={vi.fn()}
        onSave={onSave}
        uploadImageFn={uploadImageFn}
      />
    );

    const textarea = screen.getByPlaceholderText('Nội dung bài viết');
    await user.clear(textarea);
    await user.type(textarea, '  Bài viết đã cập nhật  ');

    const privacySelect = screen.getByRole('combobox');
    await user.selectOptions(privacySelect, 'friends');

    const fileInput = document.body.querySelector('input[type="file"]');
    const validFile = new File(['fake-png-bytes'], 'photo.png', { type: 'image/png' });
    await user.upload(fileInput, validFile);

    await waitFor(() => {
      expect(uploadImageFn).toHaveBeenCalledWith(validFile);
    });

    await user.click(screen.getByRole('button', { name: /^Lưu$/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        content: 'Bài viết đã cập nhật',
        imageUrl: 'https://cdn.example.com/new-photo.png',
        imageCleanupToken: 'tok-123',
        privacy: 'friends',
        forcePost: false,
      });
    });
  });

  test('stays open and shows error message when onSave fails', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSave = vi.fn().mockRejectedValue(new Error('Lỗi kết nối máy chủ'));

    render(
      <EditPostModal
        isOpen={true}
        post={basePost}
        onClose={onClose}
        onSave={onSave}
      />
    );

    await user.click(screen.getByRole('button', { name: /^Lưu$/i }));

    await waitFor(() => {
      expect(screen.getByText('Lỗi kết nối máy chủ')).toBeTruthy();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Chỉnh sửa bài viết')).toBeTruthy();
  });
});
