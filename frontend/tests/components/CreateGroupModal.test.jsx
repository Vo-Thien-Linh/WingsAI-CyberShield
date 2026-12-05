// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../src/services/friendService', () => ({
  friendService: {
    getFriendsList: vi.fn(),
  },
}));

vi.mock('../../src/services/messageService', () => ({
  messageService: {
    createGroup: vi.fn(),
  },
}));

import { friendService } from '../../src/services/friendService';
import { messageService } from '../../src/services/messageService';
import CreateGroupModal from '../../src/components/CreateGroupModal';

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('CreateGroupModal — Real React Component Tests', () => {
  const mockFriends = [
    { id: 'u-1', full_name: 'Alice Nguyen', username: 'alice', avatar_url: '/a.png' },
    { id: 'u-2', full_name: 'Bob Tran', username: 'bob', avatar_url: '/b.png' },
    { id: 'u-3', full_name: 'Charlie Le', username: 'charlie', avatar_url: '/c.png' },
  ];

  test('loads friends, filters by search, enforces >=2 members, and creates group on submit', async () => {
    const user = userEvent.setup();
    friendService.getFriendsList.mockResolvedValue(mockFriends);
    messageService.createGroup.mockResolvedValue({ id: 'grp-1', name: 'Nhóm Đồ Án' });

    const onClose = vi.fn();
    const onGroupCreated = vi.fn();

    render(
      <CreateGroupModal
        isOpen={true}
        onClose={onClose}
        onGroupCreated={onGroupCreated}
        currentUser={{ id: 'me' }}
      />
    );

    // Wait for friends to load from service
    await waitFor(() => {
      expect(screen.getByText('Alice Nguyen')).toBeTruthy();
    });

    // Enter group name
    const nameInput = screen.getByPlaceholderText(/Hội Bạn Thân/i);
    await user.type(nameInput, 'Nhóm Đồ Án');

    // Submit button must stay disabled with 0 or 1 selected friend
    const submitBtn = screen.getAllByRole('button').at(-1);
    expect(submitBtn.disabled).toBe(true);

    // Select first friend -> still disabled (< 2)
    await user.click(screen.getByText('Alice Nguyen'));
    expect(screen.getByText('Đã chọn: 1 người')).toBeTruthy();
    expect(submitBtn.disabled).toBe(true);

    // Filter friends list to find Bob
    const searchInputs = screen.getAllByRole('textbox');
    await user.type(searchInputs[1], 'bob');
    expect(screen.queryByText('Charlie Le')).toBeNull();
    expect(screen.getByText('Bob Tran')).toBeTruthy();

    // Select second friend -> submit button becomes enabled
    await user.click(screen.getByText('Bob Tran'));
    expect(screen.getByText('Đã chọn: 2 người')).toBeTruthy();
    expect(submitBtn.disabled).toBe(false);

    // Submit and verify service call + callbacks
    await user.click(submitBtn);

    await waitFor(() => {
      expect(messageService.createGroup).toHaveBeenCalledWith('Nhóm Đồ Án', ['u-1', 'u-2']);
      expect(onGroupCreated).toHaveBeenCalledWith({ id: 'grp-1', name: 'Nhóm Đồ Án' });
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  test('displays error banner when loading friends fails', async () => {
    friendService.getFriendsList.mockRejectedValue(new Error('Network down'));

    render(
      <CreateGroupModal
        isOpen={true}
        onClose={vi.fn()}
        onGroupCreated={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Không thể tải danh sách bạn bè')).toBeTruthy();
    });
  });

  test('renders nothing when closed, handles non-array friends response, allows deselect, and shows submit error', async () => {
    const user = userEvent.setup();
    friendService.getFriendsList.mockResolvedValueOnce(null);

    const { container, rerender } = render(
      <CreateGroupModal
        isOpen={false}
        onClose={vi.fn()}
        onGroupCreated={vi.fn()}
      />
    );
    expect(container.innerHTML).toBe('');

    // Open with non-array friends payload -> empty state
    rerender(
      <CreateGroupModal
        isOpen={true}
        onClose={vi.fn()}
        onGroupCreated={vi.fn()}
      />
    );
    await waitFor(() => {
      expect(screen.getByText('Bạn chưa có bạn bè nào để tạo nhóm.')).toBeTruthy();
    });

    // Close and re-open with real friends, test toggle off and createGroup rejection
    rerender(
      <CreateGroupModal
        isOpen={false}
        onClose={vi.fn()}
        onGroupCreated={vi.fn()}
      />
    );

    friendService.getFriendsList.mockResolvedValueOnce(mockFriends);
    messageService.createGroup.mockRejectedValueOnce(new Error('Tên nhóm đã tồn tại'));
    const onClose = vi.fn();

    rerender(
      <CreateGroupModal
        isOpen={true}
        onClose={onClose}
        onGroupCreated={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Alice Nguyen')).toBeTruthy();
    });

    // Select and deselect Alice to test toggle removal branch
    await user.click(screen.getByText('Alice Nguyen'));
    expect(screen.getByText('Đã chọn: 1 người')).toBeTruthy();
    await user.click(screen.getByText('Alice Nguyen'));
    expect(screen.getByText('Đã chọn: 0 người')).toBeTruthy();

    // Select Alice + Bob, enter name, and trigger rejected submit
    await user.click(screen.getByText('Alice Nguyen'));
    await user.click(screen.getByText('Bob Tran'));
    await user.type(screen.getByPlaceholderText(/Hội Bạn Thân/i), 'Nhóm Bị Lỗi');
    await user.click(screen.getAllByRole('button').at(-1));

    await waitFor(() => {
      expect(screen.getByText('Tên nhóm đã tồn tại')).toBeTruthy();
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
