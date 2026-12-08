// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
vi.mock('../../src/api/client',()=>({fetchNotifications:vi.fn(),fetchUnreadNotificationsCount:vi.fn(),markNotificationAsRead:vi.fn(),markAllNotificationsAsRead:vi.fn(),deleteNotificationApi:vi.fn(),clearReadNotificationsApi:vi.fn()}));
import * as api from '../../src/api/client';
import { useNotifications } from '../../src/hooks/useNotifications';
const user={id:'u1'}, server={id:101,recipientId:'u1',type:'like',content:'New like',isRead:false};
const local={id:'notif-1800000000001',recipientId:'u1',type:'system',content:'Local alert',isRead:false};
const store=()=>JSON.parse(localStorage.getItem('nexussocial_local_notifs_u1')||'[]');
const flush=async()=>{await act(async()=>{await Promise.resolve();});};
beforeEach(()=>{
  localStorage.clear();vi.useFakeTimers();
  api.fetchNotifications.mockReset().mockResolvedValue({success:true,data:[server],unreadCount:1});
  api.fetchUnreadNotificationsCount.mockReset().mockResolvedValue({success:true,unreadCount:1});
  for(const name of ['markNotificationAsRead','markAllNotificationsAsRead','deleteNotificationApi','clearReadNotificationsApi'])api[name].mockReset().mockResolvedValue({success:true,unreadCount:0});
  vi.spyOn(console,'warn').mockImplementation(()=>{});vi.spyOn(console,'error').mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();});
test('anonymous sessions neither fetch nor retain previous account notifications',async()=>{
  const {result}=renderHook(()=>useNotifications({currentUser:null,activeTab:'home'}));await flush();
  expect(result.current.notifications).toEqual([]);expect(result.current.unreadCount).toBe(0);expect(api.fetchNotifications).not.toHaveBeenCalled();
  await act(async()=>{await result.current.refreshNotifications(true);await result.current.handleMarkAsRead(10);await result.current.handleMarkAllAsRead();await result.current.handleDeleteNotification(10);await result.current.handleClearReadNotifications();});
  expect(result.current.addLocalNotification({content:'anonymous'})).toBe(false);
});
test.each(['{','{}','null'])('invalid local storage does not prevent fetching server notifications: %s',async(raw)=>{
  localStorage.setItem('nexussocial_local_notifs_u1',raw);const {result}=renderHook(()=>useNotifications({currentUser:user,activeTab:'home'}));await flush();
  expect(result.current.notifications).toEqual([server]);expect(result.current.isLoading).toBe(false);
});
test('initial load removes legacy and foreign notifications, merges local alerts and counts unread',async()=>{
  localStorage.setItem('nexussocial_local_notifs_u1',JSON.stringify([local,{id:'notif-1',recipientId:'u1'},null,{id:'notif-1800000000002',recipientId:'u2'}]));
  const {result}=renderHook(()=>useNotifications({currentUser:user,activeTab:'home'}));await flush();
  expect(result.current.notifications.map(n=>n.id)).toEqual(expect.arrayContaining([101,local.id]));expect(result.current.unreadCount).toBe(2);expect(store()).toEqual([local]);expect(result.current.toastNotification).toBeNull();
});
test('local notifications are scoped to their owner, persisted and expire as toasts',async()=>{
  const {result}=renderHook(()=>useNotifications({currentUser:user,activeTab:'home'}));await flush();
  expect(result.current.addLocalNotification({recipientId:'u2'})).toBe(false);
  act(()=>{expect(result.current.addLocalNotification({content:'Action completed'})).toBe(true);});
  expect(result.current.toastNotification).toMatchObject({content:'Action completed',type:'system',recipientId:'u1'});expect(result.current.unreadCount).toBe(2);expect(store()).toHaveLength(1);
  await act(async()=>vi.advanceTimersByTimeAsync(4500));expect(result.current.toastNotification).toBeNull();
});
test('marking a local notification read does not send its synthetic ID to the server',async()=>{
  localStorage.setItem('nexussocial_local_notifs_u1',JSON.stringify([local]));const {result}=renderHook(()=>useNotifications({currentUser:user,activeTab:'home'}));await flush();
  await act(async()=>result.current.handleMarkAsRead(local.id));expect(store()[0].isRead).toBe(true);expect(result.current.unreadCount).toBe(1);expect(api.markNotificationAsRead).not.toHaveBeenCalled();
  await act(async()=>result.current.handleMarkAsRead(local.id));expect(result.current.unreadCount).toBe(1);
  api.markNotificationAsRead.mockResolvedValue({success:true,unreadCount:1});
  await act(async()=>result.current.handleMarkAsRead('missing'));expect(result.current.unreadCount).toBe(1);
});
test('reading, deleting and clearing server notifications synchronize the correct user and ID',async()=>{
  const {result}=renderHook(()=>useNotifications({currentUser:user,activeTab:'home'}));await flush();
  await act(async()=>result.current.handleMarkAsRead(101));expect(api.markNotificationAsRead).toHaveBeenCalledWith({userId:'u1',notificationId:101});expect(result.current.notifications[0].isRead).toBe(true);expect(result.current.unreadCount).toBe(0);
  await act(async()=>result.current.handleDeleteNotification(101));expect(result.current.notifications).toEqual([]);expect(api.deleteNotificationApi).toHaveBeenCalledWith({userId:'u1',notificationId:101});
  await act(async()=>result.current.handleMarkAllAsRead());expect(api.markAllNotificationsAsRead).toHaveBeenCalledWith({userId:'u1'});
  await act(async()=>result.current.handleClearReadNotifications());expect(api.clearReadNotificationsApi).toHaveBeenCalledWith({userId:'u1'});
});
test('deleting an unread local notification decrements once and clearing read items keeps unread ones',async()=>{
  localStorage.setItem('nexussocial_local_notifs_u1',JSON.stringify([local]));const {result}=renderHook(()=>useNotifications({currentUser:user,activeTab:'home'}));await flush();
  await act(async()=>result.current.handleDeleteNotification(local.id));expect(result.current.unreadCount).toBe(1);expect(api.deleteNotificationApi).not.toHaveBeenCalled();expect(store()).toEqual([]);
  await act(async()=>result.current.handleMarkAllAsRead());expect(result.current.notifications.every(n=>n.isRead)).toBe(true);
  act(()=>result.current.addLocalNotification({...local,id:'notif-1800000000003'}));await act(async()=>result.current.handleClearReadNotifications());expect(result.current.notifications).toHaveLength(1);expect(result.current.notifications[0].isRead).toBe(false);
});
test('a fresh unread server notification creates a toast, but visiting the notifications tab suppresses it',async()=>{
  const {result,rerender}=renderHook(props=>useNotifications(props),{initialProps:{currentUser:user,activeTab:'home'}});await flush();
  const next={...server,id:102};api.fetchNotifications.mockResolvedValue({success:true,data:[next,server],unreadCount:2});
  await act(async()=>result.current.refreshNotifications());expect(result.current.toastNotification.id).toBe(102);
  act(()=>result.current.setToastNotification(null));api.fetchNotifications.mockResolvedValue({success:true,data:[{...server,id:103},next,server],unreadCount:3});
  rerender({currentUser:user,activeTab:'notifications'});await flush();expect(result.current.toastNotification).toBeNull();
});
test('polling refreshes new server data and cleans up its interval on unmount',async()=>{
  const {result,unmount}=renderHook(()=>useNotifications({currentUser:user,activeTab:'home'}));await flush();api.fetchUnreadNotificationsCount.mockResolvedValue({success:true,unreadCount:2});
  await act(async()=>vi.advanceTimersByTimeAsync(25000));expect(api.fetchUnreadNotificationsCount).toHaveBeenCalledWith({userId:'u1'});expect(api.fetchNotifications).toHaveBeenCalledTimes(2);
  api.fetchUnreadNotificationsCount.mockRejectedValue(new Error('offline'));await act(async()=>vi.advanceTimersByTimeAsync(25000));expect(result.current.isLoading).toBe(false);
  unmount();expect(vi.getTimerCount()).toBe(0);
});
test('late responses from a previous account cannot replace the current inbox',async()=>{
  let resolveOld;api.fetchNotifications.mockImplementationOnce(()=>new Promise(resolve=>{resolveOld=resolve;})).mockResolvedValue({success:true,data:[{...server,id:202,recipientId:'u2'}],unreadCount:1});
  const {result,rerender}=renderHook(props=>useNotifications(props),{initialProps:{currentUser:user,activeTab:'home'}});rerender({currentUser:{id:'u2'},activeTab:'home'});await flush();
  await act(async()=>resolveOld({success:true,data:[server],unreadCount:100}));expect(result.current.notifications.map(n=>n.id)).toEqual([202]);expect(result.current.unreadCount).toBe(1);
  rerender({currentUser:null,activeTab:'home'});await flush();expect(result.current.notifications).toEqual([]);
});
test('only the newest refresh result is applied when requests overlap',async()=>{
  const {result}=renderHook(()=>useNotifications({currentUser:user,activeTab:'home'}));await flush();let resolveOld;
  api.fetchNotifications.mockImplementationOnce(()=>new Promise(resolve=>{resolveOld=resolve;})).mockResolvedValueOnce({success:true,data:[{...server,id:302}],unreadCount:1});
  let old;act(()=>{old=result.current.refreshNotifications(true);});await act(async()=>result.current.refreshNotifications(true));
  await act(async()=>{resolveOld({success:true,data:[server],unreadCount:5});await old;});expect(result.current.notifications.map(n=>n.id)).toEqual([302]);expect(result.current.isLoading).toBe(false);
});
test('server failures preserve the last displayed inbox and optimistic actions',async()=>{
  const {result}=renderHook(()=>useNotifications({currentUser:user,activeTab:'home'}));await flush();api.fetchNotifications.mockRejectedValue(new Error('offline'));
  await act(async()=>result.current.refreshNotifications(true));expect(result.current.notifications).toHaveLength(1);expect(result.current.isLoading).toBe(false);
  for(const method of ['markNotificationAsRead','markAllNotificationsAsRead','deleteNotificationApi','clearReadNotificationsApi'])api[method].mockRejectedValue(new Error('offline'));
  await act(async()=>result.current.handleMarkAsRead(101));await act(async()=>result.current.handleMarkAllAsRead());await act(async()=>result.current.handleDeleteNotification(101));await act(async()=>result.current.handleClearReadNotifications());expect(result.current.notifications).toEqual([]);
});
