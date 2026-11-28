// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DeletePostModal from '../../src/components/DeletePostModal';

afterEach(() => {
  cleanup();
});

describe('DeletePostModal — Real React Component Tests', () => {
  const samplePost = {
    id: 'post-101',
    content: 'Nội dung bài viết sắp bị xóa',
    createdAt: '5 phút trước',
    author: { name: 'Nguyễn Văn A', avatar: '/avatar.png' },
  };

  test('renders nothing when isOpen is false', () => {
    const { container } = render(
      <DeletePostModal
        isOpen={false}
        post={samplePost}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    expect(container.innerHTML).toBe('');
    expect(screen.queryByText('Xác nhận xóa bài viết?')).toBeNull();
  });

  test('mounts into document.body via React Portal with fixed viewport overlay', () => {
    const { container } = render(
      <DeletePostModal
        isOpen={true}
        post={samplePost}
        isDeleting={false}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    // Portal renders outside the test root container directly into document.body
    expect(container.innerHTML).toBe('');
    const heading = screen.getByText('Xác nhận xóa bài viết?');
    expect(document.body.contains(heading)).toBe(true);

    const overlay = document.body.querySelector('.fixed.inset-0');
    expect(overlay).not.toBeNull();
    expect(overlay.className).toContain('z-[100]');
    expect(document.body.querySelector('.overflow-y-auto')).not.toBeNull();
    expect(screen.getByText('Nguyễn Văn A')).toBeTruthy();
    expect(screen.getByText('"Nội dung bài viết sắp bị xóa"')).toBeTruthy();
  });

  test('invokes onConfirm and onCancel on user clicks and Escape key', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(
      <DeletePostModal
        isOpen={true}
        post={samplePost}
        isDeleting={false}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    );

    await user.click(screen.getByRole('button', { name: /Xác nhận xóa/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Hủy bỏ/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  test('shows error message and disables action buttons while deleting', () => {
    render(
      <DeletePostModal
        isOpen={true}
        post={samplePost}
        isDeleting={true}
        errorMessage="Không thể xóa bài viết lúc này"
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(screen.getByText('Không thể xóa bài viết lúc này')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Đang xóa/i }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: /Hủy bỏ/i }).disabled).toBe(true);
  });
});
