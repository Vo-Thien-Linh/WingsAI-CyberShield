// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/services/settingsService',()=>({settingsService:{getSettings:vi.fn(),getBlockedUsers:vi.fn(),updateSafety:vi.fn(),updateProfile:vi.fn(),changePassword:vi.fn(),toggle2FA:vi.fn(),updatePrivacy:vi.fn(),updateNotifications:vi.fn(),updateAppearance:vi.fn(),unblockUser:vi.fn()}}));
vi.mock('../../src/utils/soundUtil',()=>({playNotificationSound:vi.fn()}));
vi.mock('../../src/api/client',()=>({fetchUserTrustHistory:vi.fn()}));
import {settingsService as service} from '../../src/services/settingsService';
import {playNotificationSound} from '../../src/utils/soundUtil';
import SettingsView from '../../src/components/SettingsView';
import {t} from '../../src/utils/i18n';
import {viewer} from '../helpers/browser-fixtures';
const flush=async()=>act(async()=>{await Promise.resolve();});
const tab=async name=>{const button=screen.getAllByRole('button').find(item=>item.textContent.includes(t(`settings.tab.${name}`)));expect(button).toBeTruthy();fireEvent.click(button);await flush();};
beforeEach(()=>{
  localStorage.clear();vi.useFakeTimers();for(const fn of Object.values(service))fn.mockReset().mockResolvedValue({success:true});
  service.getSettings.mockResolvedValue({...viewer,filter_keywords:'spam, scam'});service.getBlockedUsers.mockResolvedValue([]);
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();});
test.each(['safety','profile','security','privacy','blocked','notifications','appearance'])('settings %s panel opens and renders its controls',async name=>{
  render(<SettingsView currentUser={viewer}/>);await flush();await tab(name);expect(screen.getAllByRole('heading').length).toBeGreaterThan(0);expect(service.getSettings).toHaveBeenCalledWith(viewer);
});
test('safety settings normalize added keywords, prevent duplicates and save the policy',async()=>{
  const update=vi.fn();render(<SettingsView currentUser={viewer} onUpdateUser={update}/>);await flush();
  const input=screen.getByPlaceholderText(t('safety.input_placeholder'));fireEvent.change(input,{target:{value:'  Spam  '}});fireEvent.keyDown(input,{key:'Enter'});expect(screen.getByText('Từ khóa này đã tồn tại trong danh sách cấm!')).toBeTruthy();
  fireEvent.change(input,{target:{value:'  NEW-WORD  '}});fireEvent.keyDown(input,{key:'Enter'});
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:t('safety.save_btn')})));expect(service.updateSafety.mock.lastCall[0].filter_keywords).toContain('new-word');expect(update).toHaveBeenCalledWith(expect.objectContaining({settings:expect.any(Object)}));
  expect(screen.getByText('Đã lưu danh sách từ khóa cấm thành công!')).toBeTruthy();
});
test.each(['updateSafety','updateProfile','updatePrivacy','updateNotifications'])('%s errors remain visible rather than reporting success',async method=>{
  const config={updateSafety:['safety','safety.save_btn'],updateProfile:['profile','settings_profile.save_btn'],updatePrivacy:['privacy','privacy.save_btn'],updateNotifications:['notifications',null]};
  service[method].mockRejectedValue(new Error('Lỗi lưu từ máy chủ'));render(<SettingsView currentUser={viewer}/>);await flush();const [panel,key]=config[method];await tab(panel);
  const save=key?screen.getByRole('button',{name:t(key)}):screen.getAllByRole('button').find(b=>/Lưu.*thông báo/i.test(b.textContent));expect(save).toBeTruthy();await act(async()=>fireEvent.click(save));expect(screen.getByText('Lỗi lưu từ máy chủ')).toBeTruthy();
});
test('profile save sends edited fields and notifies the parent',async()=>{
  const update=vi.fn();render(<SettingsView currentUser={viewer} onUpdateUser={update}/>);await flush();await tab('profile');fireEvent.change(screen.getByDisplayValue(viewer.full_name),{target:{value:'Tên mới'}});
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:t('settings_profile.save_btn')})));expect(service.updateProfile).toHaveBeenCalledWith(expect.objectContaining({full_name:'Tên mới'}));expect(update).toHaveBeenCalledWith(expect.objectContaining({name:'Tên mới'}));
});
test('too short a profile name is rejected before contacting the backend',async()=>{
  render(<SettingsView currentUser={viewer}/>);await flush();await tab('profile');fireEvent.change(screen.getByDisplayValue(viewer.full_name),{target:{value:'An'}});fireEvent.click(screen.getByRole('button',{name:t('settings_profile.save_btn')}));expect(service.updateProfile).not.toHaveBeenCalled();expect(screen.getByText('Tên hiển thị phải từ 3 - 30 ký tự')).toBeTruthy();
});
test.each([
  ['', 'NewPassword123','NewPassword123','Vui lòng nhập mật khẩu hiện tại'],['OldPassword123','short','short','Mật khẩu mới bắt buộc'],
  ['OldPassword123','NewPassword123','OtherPassword123','Mật khẩu xác nhận không khớp'],['SamePassword123','SamePassword123','SamePassword123','không được trùng'],
])('password change rejects invalid input %s',async(oldPassword,newPassword,confirm,message)=>{
  render(<SettingsView currentUser={viewer}/>);await flush();await tab('security');const inputs=screen.getAllByPlaceholderText('••••••••');[oldPassword,newPassword,confirm].forEach((value,i)=>fireEvent.change(inputs[i],{target:{value}}));await act(async()=>fireEvent.submit(document.querySelector('form')));expect(service.changePassword).not.toHaveBeenCalled();expect(screen.getByText(new RegExp(message))).toBeTruthy();
});
test('password change submits credentials, clears them and supports visibility toggles',async()=>{
  render(<SettingsView currentUser={viewer}/>);await flush();await tab('security');const inputs=screen.getAllByPlaceholderText('••••••••');['OldPassword123','NewPassword123','NewPassword123'].forEach((value,i)=>fireEvent.change(inputs[i],{target:{value}}));
  for(const button of screen.getAllByTitle(t('security.show_pwd')))fireEvent.click(button);expect(inputs.every(input=>input.type==='text')).toBe(true);
  await act(async()=>fireEvent.submit(document.querySelector('form')));expect(service.changePassword).toHaveBeenCalledWith({old_password:'OldPassword123',new_password:'NewPassword123',confirm_password:'NewPassword123'});expect(inputs.every(input=>input.value==='')).toBe(true);
});
test('privacy settings save selected audience and publish the update to the parent',async()=>{
  const update=vi.fn();render(<SettingsView currentUser={viewer} onUpdateUser={update}/>);await flush();await tab('privacy');
  fireEvent.click(screen.getByText(t('privacy.friends')));
  fireEvent.click(screen.getByText(t('privacy.friends_of_friends')));
  for(const toggle of screen.getAllByRole('switch'))fireEvent.click(toggle);
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:t('privacy.save_btn')})));expect(service.updatePrivacy).toHaveBeenCalledWith(expect.objectContaining({post_default_privacy:'friends',who_can_send_friend_requests:'friends_of_friends',show_email:true,show_phone:true}));expect(update).toHaveBeenCalledWith(expect.objectContaining({settings:expect.objectContaining({post_default_privacy:'friends'})}));
});
test('blocked users can be unblocked and are removed from the list',async()=>{
  service.getBlockedUsers.mockResolvedValue([{id:'u2',name:'Bình',username:'binh'}]);const update=vi.fn();render(<SettingsView currentUser={viewer} onUpdateUser={update}/>);await flush();await tab('blocked');
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:t('blocked.unblock_btn')})));expect(service.unblockUser).toHaveBeenCalledWith('u2');expect(screen.queryByText('Bình')).toBeNull();expect(update).toHaveBeenCalledWith({blocked_users_updated:expect.any(Number)});
});

test('failed unblock preserves the user and explains the error', async () => {
  service.getBlockedUsers.mockResolvedValue([
    { id: 'u2', name: 'Bình', username: 'binh', avatar: '/binh.png', blocked_at: '03/12/2026' }
  ]);
  service.unblockUser.mockRejectedValue(new Error('Không thể bỏ chặn lúc này'));
  const update = vi.fn();
  render(<SettingsView currentUser={viewer} onUpdateUser={update} />);
  await flush();
  await tab('blocked');

  await act(async () => fireEvent.click(screen.getByRole('button', { name: t('blocked.unblock_btn') })));
  expect(screen.getByText('Bình')).toBeTruthy();
  expect(screen.getByText(/03\/12\/2026/)).toBeTruthy();
  expect(screen.getByText('Không thể bỏ chặn lúc này')).toBeTruthy();
  expect(update).not.toHaveBeenCalled();
});

test('security uses the returned two-factor state and preserves it after a failed request', async () => {
  service.toggle2FA.mockResolvedValueOnce({ data: { two_factor_enabled: true } })
    .mockRejectedValueOnce(new Error('Không thể tắt xác thực'))
    .mockResolvedValueOnce({ data: { two_factor_enabled: false } });
  render(<SettingsView currentUser={viewer} />);
  await flush();
  await tab('security');

  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Kích hoạt 2FA' })));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Vô hiệu hóa 2FA' })));
  expect(screen.getByText('Không thể tắt xác thực')).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Vô hiệu hóa 2FA' })));
  expect(screen.getByRole('button', { name: 'Kích hoạt 2FA' })).toBeTruthy();
  expect(service.toggle2FA).toHaveBeenCalledTimes(3);
});

test('notifications preview audio and save the selected preferences', async () => {
  playNotificationSound.mockClear();
  const update = vi.fn();
  render(<SettingsView currentUser={viewer} onUpdateUser={update} />);
  await flush();
  await tab('notifications');

  fireEvent.click(screen.getByTitle('Nghe thử âm thanh thông báo'));
  const [aiWarnings, likes, , , messages, calls, sound] = screen.getAllByRole('checkbox');
  fireEvent.click(aiWarnings);
  fireEvent.click(likes);
  expect(messages.checked).toBe(true);
  fireEvent.click(calls);
  fireEvent.click(sound);
  expect(playNotificationSound).toHaveBeenCalledTimes(1);
  fireEvent.click(sound);
  expect(playNotificationSound).toHaveBeenCalledTimes(2);

  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu Cài Đặt Thông Báo' })));
  const preferences = {
    notify_ai_warnings: false,
    notify_likes: false,
    notify_comments: true,
    notify_friend_requests: true,
    notify_messages: true,
    notify_calls: false,
    sound_enabled: true
  };
  expect(service.updateNotifications).toHaveBeenCalledWith(preferences);
  expect(update).toHaveBeenCalledWith({ settings: expect.objectContaining(preferences) });
});

test('appearance sends the current language with theme changes and applies new languages', async () => {
  const setTheme = vi.fn();
  const update = vi.fn();
  const { rerender } = render(<SettingsView currentUser={viewer} onSetTheme={setTheme} onUpdateUser={update} />);
  await flush();
  await tab('appearance');

  fireEvent.click(screen.getByText(t('appearance.dark_title')));
  expect(setTheme).toHaveBeenLastCalledWith('dark');
  expect(service.updateAppearance).toHaveBeenLastCalledWith({ theme: 'dark', language: 'vi' });
  rerender(<SettingsView currentUser={viewer} theme="dark" onSetTheme={setTheme} onUpdateUser={update} />);
  fireEvent.click(screen.getByRole('button', { name: /English/ }));
  expect(localStorage.getItem('nexussocial_language')).toBe('en');
  expect(update).toHaveBeenLastCalledWith({ settings: expect.objectContaining({ language: 'en' }) });
  expect(service.updateAppearance).toHaveBeenLastCalledWith({ theme: 'dark', language: 'en' });

  fireEvent.click(screen.getByText(t('appearance.light_title')));
  expect(setTheme).toHaveBeenLastCalledWith('light');
  expect(service.updateAppearance).toHaveBeenLastCalledWith({ theme: 'light', language: 'en' });
  fireEvent.click(screen.getByRole('button', { name: /Vietnamese|Tiếng Việt/ }));
  expect(localStorage.getItem('nexussocial_language')).toBe('vi');
  expect(service.updateAppearance).toHaveBeenLastCalledWith({ theme: 'light', language: 'vi' });
});
