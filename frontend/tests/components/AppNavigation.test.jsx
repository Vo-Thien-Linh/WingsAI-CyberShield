// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import App from '../../src/App';
import {installBrowserFixtures,viewer} from '../helpers/browser-fixtures';

beforeEach(()=>{installBrowserFixtures();window.location.hash='';});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();window.location.hash='';});
const settle=async()=>{await act(async()=>{await Promise.resolve();await Promise.resolve();});};
test('signed-in user loads the feed, navigates the main tabs, and returns home',async()=>{
  render(<App/>);await screen.findByText(/Bài viết kiểm thử/);
  for(const tab of ['Bạn bè','Nhóm','Tin nhắn','Thông báo']){
    fireEvent.click(screen.getByTitle(tab));await settle();
    expect(document.getElementById('main-content')).toBeTruthy();
  }
  const home=screen.getAllByRole('button',{name:/^Trang chủ$/})[0];fireEvent.click(home);await settle();
  expect(screen.getByText(/Bài viết kiểm thử/)).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/api/posts'),expect.anything());
});
test('an expired session is removed and the login flow becomes available',async()=>{
  render(<App/>);await settle();act(()=>window.dispatchEvent(new CustomEvent('wings:session-expired')));await settle();
  expect(localStorage.getItem('nexussocial_token')).toBeNull();
  expect(screen.getAllByText(/Đăng nhập/).length).toBeGreaterThan(0);
});
test('offline state presents recovery actions and returns to the application when online',async()=>{
  render(<App/>);await settle();act(()=>window.dispatchEvent(new Event('offline')));
  expect(await screen.findByText(/Mất kết nối mạng hoặc không thể liên lạc/)).toBeTruthy();
  act(()=>window.dispatchEvent(new Event('online')));await settle();expect(screen.queryByText(/Mất kết nối mạng hoặc không thể liên lạc/)).toBeNull();
});
test.each(['ADMIN','MODERATOR'])('%s can open their authorized moderation workspace',async(role)=>{
  installBrowserFixtures({...viewer,role});render(<App/>);await settle();
  const buttons=screen.getAllByRole('button').filter(button=>/Kiểm duyệt|Quản trị/.test(button.textContent));
  expect(buttons.length).toBeGreaterThan(0);fireEvent.click(buttons[0]);await settle();
  expect(screen.getAllByText(/Kiểm duyệt|Quản trị/).length).toBeGreaterThan(0);
});
