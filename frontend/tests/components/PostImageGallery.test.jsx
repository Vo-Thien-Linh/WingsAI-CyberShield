// @vitest-environment jsdom
import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import PostImageGallery from '../../src/components/PostImageGallery';

afterEach(cleanup);

describe('PostImageGallery', () => {
  it('keeps old single-image posts zoomable', () => {
    render(<PostImageGallery fallback="/old.jpg" />);
    expect(screen.getByAltText('Ảnh đính kèm bài viết').getAttribute('src')).toBe('/old.jpg');
  });
  it('shows each image and opens the selected image', () => {
    render(<PostImageGallery imageUrls={['/a.jpg', '/b.jpg']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Phóng to: Ảnh đính kèm bài viết 2' }));
    expect(screen.getByRole('dialog').querySelector('img').getAttribute('src')).toBe('/b.jpg');
    fireEvent.click(screen.getByRole('button', { name: 'Đóng ảnh' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
