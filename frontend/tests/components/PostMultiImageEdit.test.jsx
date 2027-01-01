// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import EditPostModal from '../../src/components/EditPostModal';

afterEach(cleanup);

test('removing the first image promotes the next image when saving', async () => {
  const onSave = vi.fn().mockResolvedValue({});
  render(<EditPostModal isOpen post={{ id: '1', content: 'Bài viết', image: '/a.png', imageUrls: ['/a.png', '/b.png', '/c.png'] }}
    onSave={onSave} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh' }));
  await act(async () => fireEvent.submit(document.querySelector('form')));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ imageUrl: '/b.png', imageUrls: ['/b.png', '/c.png'] }));
});
