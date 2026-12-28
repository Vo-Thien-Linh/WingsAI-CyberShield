// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import EditPostModal from '../../src/components/EditPostModal';
import CreatePostCard from '../../src/components/CreatePostCard';
import { createPost } from '../../src/api/client';

vi.mock('../../src/api/client', () => ({ createPost: vi.fn(), previewPostImage: vi.fn(), uploadPostImage: vi.fn(), uploadPostVideo: vi.fn() }));

afterEach(cleanup);

test('choosing edit on a moderation warning keeps the editor open and returns focus to the text', async () => {
  const onClose = vi.fn();
  const onSave = vi.fn().mockResolvedValueOnce({ nudge: true, warningType: 'toxic' }).mockResolvedValueOnce({});
  render(<EditPostModal isOpen post={{ id: '1', content: 'Nội dung cũ' }} onClose={onClose} onSave={onSave} />);
  const input = screen.getByPlaceholderText('Nội dung bài viết');
  await act(async () => fireEvent.submit(input.closest('form')));
  const edit = screen.getByRole('button', { name: 'Chỉnh sửa' });
  fireEvent.mouseDown(edit);
  fireEvent.click(edit);
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.queryByRole('heading', { name: 'Ngôn ngữ tiêu cực' })).toBeNull();
  expect(document.activeElement).toBe(input);
  fireEvent.change(input, { target: { value: 'Nội dung đã sửa' } });
  expect(input.value).toBe('Nội dung đã sửa');
  expect(onSave).toHaveBeenCalledTimes(1);
  await act(async () => fireEvent.submit(input.closest('form')));
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ content: 'Nội dung đã sửa' }));
});

test('returning from a new-post warning focuses the draft without submitting again', async () => {
  vi.mocked(createPost).mockReset().mockResolvedValueOnce({ nudge: true, warningType: 'toxic' });
  render(<CreatePostCard currentUser={{ id: 'u1', name: 'An' }} onAddPost={vi.fn()} />);
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'Bản nháp' } });
  await act(async () => fireEvent.submit(input.closest('form')));
  const edit = screen.getByRole('button', { name: 'Chỉnh sửa' });
  fireEvent.mouseDown(edit);
  fireEvent.click(edit);
  expect(document.activeElement).toBe(input);
  fireEvent.change(input, { target: { value: 'Bản nháp mới' } });
  expect(input.value).toBe('Bản nháp mới');
  expect(createPost).toHaveBeenCalledTimes(1);
});
