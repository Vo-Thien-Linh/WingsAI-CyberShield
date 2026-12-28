// @vitest-environment jsdom
import { afterEach, expect, test } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ZoomableImage from '../../src/components/ZoomableImage';

afterEach(cleanup);

test('opens the full image and closes with Escape, restoring focus', () => {
  render(<ZoomableImage src="/photo.jpg" alt="Ảnh bài viết" />);
  const trigger = screen.getByRole('button', { name: 'Phóng to: Ảnh bài viết' });
  trigger.focus();
  fireEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: 'Xem ảnh: Ảnh bài viết' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Đóng ảnh' })).toBe(document.activeElement);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

test('clicking the image keeps the viewer open and the backdrop closes it', () => {
  render(<ZoomableImage src="/photo.jpg" alt="Ảnh bình luận" />);
  fireEvent.click(screen.getByRole('button', { name: 'Phóng to: Ảnh bình luận' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.click(dialog.querySelector('img'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.click(dialog);
  expect(screen.queryByRole('dialog')).toBeNull();
});
