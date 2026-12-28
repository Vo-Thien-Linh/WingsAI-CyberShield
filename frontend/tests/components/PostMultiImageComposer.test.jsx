// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('../../src/api/client', () => ({
  createPost: vi.fn(),
  uploadPostImage: vi.fn(),
  previewPostImage: vi.fn(),
  uploadPostVideo: vi.fn(),
}));
import * as api from '../../src/api/client';
import CreatePostCard from '../../src/components/CreatePostCard';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test('uploads all selected images and submits their URLs in order', async () => {
  let previewId = 0;
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() { return 'blob:preview-' + (++previewId); }
    static revokeObjectURL() {}
  });
  api.uploadPostImage.mockImplementation(async (file) => '/' + file.name);
  api.previewPostImage.mockResolvedValue({ category: 'SAFE' });
  api.createPost.mockResolvedValue({ data: { id: '1' } });
  render(<CreatePostCard currentUser={{ id: 'u1', fullName: 'An' }} onAddPost={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ảnh du lịch' } });
  fireEvent.click(screen.getByRole('button', { name: /Ảnh \/ Media/ }));
  const files = ['a.png', 'b.png', 'c.png'].map((name) => new File(['image'], name, { type: 'image/png' }));
  await act(async () => fireEvent.change(document.querySelector('input[type=file]'), { target: { files } }));
  expect(screen.getByAltText('Ảnh xem trước 3')).toBeTruthy();
  await act(async () => fireEvent.submit(document.querySelector('form')));
  expect(api.createPost.mock.lastCall[0]).toMatchObject({ imageUrl: '/a.png', imageUrls: ['/a.png', '/b.png', '/c.png'] });
});
