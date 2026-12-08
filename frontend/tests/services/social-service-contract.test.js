// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { friendService as friends } from '../../src/services/friendService';
import { profileService as profiles } from '../../src/services/profileService';
import { livestreamService as live } from '../../src/services/livestreamService';
import { searchService } from '../../src/services/searchService';
import { searchMusic, getTrendingMusic } from '../../src/services/musicService';
import { STORY_MUSIC_LIBRARY } from '../../src/constants/storyMusicList';

const response = (data, ok = true) => ({ ok, status: ok ? 200 : 403, json: async () => data, text: async () => typeof data === 'string' ? data : JSON.stringify(data) });
beforeEach(() => {
  localStorage.clear(); friends.clearCache();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ id: 'new', success: true })));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const friendWrites = [
  ['followUser','/follow/u2','POST'],['unfollowUser','/follow/u2','DELETE'],['sendFriendRequest','/request/u2','POST'],
  ['acceptFriendRequest','/accept/u2','POST'],['rejectFriendRequest','/reject/u2','POST'],['cancelSentRequest','/cancel/u2','DELETE'],['unfriend','/u2','DELETE'],
];
test.each(friendWrites)('%s routes the friendship action and propagates server errors', async (name,path,method) => {
  localStorage.setItem('nexussocial_token', 'a.b.c');
  expect(await friends[name]('u2')).toEqual({ id: 'new', success: true });
  expect(fetch).toHaveBeenLastCalledWith(`/api/v1/friends${path}`, expect.objectContaining({ method, headers: expect.objectContaining({ Authorization: 'Bearer a.b.c' }) }));
  fetch.mockResolvedValue(response({ detail: 'Bị từ chối' },false));
  await expect(friends[name]('u2')).rejects.toThrow('Bị từ chối');
  fetch.mockResolvedValue(response({},false));
  await expect(friends[name]('u2')).rejects.toThrow('Không thể');
});
test.each([
  ['getFriendRequests', [], '/requests'], ['getFriendsList', ['An Nguyễn'], '/list?search=An%20Nguy%E1%BB%85n'], ['getFriendSuggestions', [5], '/suggestions?limit=5'],
])('%s caches results, supports refresh, and tolerates offline responses', async (name,args,path) => {
  expect(await friends[name](...args)).toBeNull();
  localStorage.setItem('nexussocial_token','bad');
  expect(await friends[name](...args)).toBeNull();
  localStorage.setItem('nexussocial_token','a.b.c');
  fetch.mockResolvedValue(response([{ id:'u2' }]));
  expect(await friends[name](...args)).toEqual([{ id:'u2' }]);
  expect(fetch.mock.lastCall[0]).toBe(`/api/v1/friends${path}`);
  await friends[name](...args); expect(fetch).toHaveBeenCalledTimes(1);
  const forceArgs = name === 'getFriendRequests' ? [true] : [...args,true];
  await friends[name](...forceArgs); expect(fetch).toHaveBeenCalledTimes(2);
  friends.clearCache(); fetch.mockResolvedValue(response({},false));
  expect(await friends[name](...args)).toBeNull();
  fetch.mockRejectedValue(new TypeError('offline'));
  expect(await friends[name](...args)).toBeNull();
});
test('friend lists use default paths; follow IDs are strings and tolerate unexpected payload shapes', async () => {
  localStorage.setItem('nexussocial_token','a.b.c');
  await friends.getFriendsList(); expect(fetch.mock.lastCall[0]).toBe('/api/v1/friends/list');
  await friends.getFriendSuggestions(); expect(fetch.mock.lastCall[0]).toBe('/api/v1/friends/suggestions?limit=20');
  for (const method of ['getFollowingIds','getFollowerIds']) {
    fetch.mockResolvedValue(response([1,'u2'])); expect(await friends[method]()).toEqual(['1','u2']);
    fetch.mockResolvedValue(response({})); expect(await friends[method]()).toEqual([]);
    fetch.mockResolvedValue(response({},false)); await expect(friends[method]()).rejects.toThrow();
    localStorage.removeItem('nexussocial_token'); expect(await friends[method]()).toBeNull();
    localStorage.setItem('nexussocial_token','a.b.c');
  }
});
test('relationship status fails safely for offline/unauthorized requests', async () => {
  expect(await friends.getFollowStatus('u2')).toMatchObject({is_following:false});
  localStorage.setItem('nexussocial_token','a.b.c');
  for(const method of ['getFollowStatus','getFriendshipStatus']) {
    fetch.mockResolvedValue(response({status:'friends',is_following:true})); expect(await friends[method]('u2')).toMatchObject({is_following:true});
    fetch.mockResolvedValue(response({},false)); expect(await friends[method]('u2')).toMatchObject(method==='getFollowStatus'?{is_following:false}:{status:'none'});
    fetch.mockRejectedValue(new TypeError('offline')); expect(await friends[method]('u2')).toMatchObject(method==='getFollowStatus'?{is_following:false}:{status:'none'});
  }
});

test('profile requests map editable fields to the backend schema', async () => {
  localStorage.setItem('nexussocial_token','a.b.c');
  await profiles.getProfile('u2'); expect(fetch.mock.lastCall[0]).toBe('/api/users/u2/profile');
  await profiles.getFriends('u2'); expect(fetch.mock.lastCall[0]).toBe('/api/users/u2/friends?limit=6');
  await profiles.getFriends('u2',20); expect(fetch.mock.lastCall[0]).toContain('limit=20');
  await profiles.getUserPosts('u2','viewer'); expect(fetch.mock.lastCall[1].headers['x-user-id']).toBe('viewer');
  await profiles.getUserPosts('u2'); expect(fetch.mock.lastCall[1].headers['x-user-id']).toBeUndefined();
  await profiles.updateProfile('u2',{ name:'An',bio:'bio',workplace:'UTC',jobTitle:'Dev',location:'HCM',hometown:'Hue',education:'Uni',highSchool:'School',relationship:'single',avatar_url:'/a',cover_url:'/c' });
  expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({full_name:'An',bio:'bio',workplace:'UTC',job_title:'Dev',location:'HCM',hometown:'Hue',education:'Uni',high_school:'School',relationship_status:'single',avatar_url:'/a',cover_url:'/c'});
  await profiles.updateProfile('u2',{full_name:'B',job_title:'QA',high_school:'H',relationship_status:'married'});
  expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({full_name:'B',job_title:'QA',high_school:'H',relationship_status:'married'});
});
test('profile validation errors retain field errors and tolerate non-JSON responses', async () => {
  fetch.mockResolvedValue(response({message:'Không hợp lệ',errors:{name:'required'}},false));
  await expect(profiles.updateProfile('u2',{})).rejects.toMatchObject({status:403,errors:{name:'required'}});
  fetch.mockResolvedValue({ok:false,status:500,json:async()=>{throw new Error('HTML')}});
  await expect(profiles.getProfile('u2')).rejects.toMatchObject({status:500,errors:null});
});
test('profile uploads send multipart data and validate upload success', async () => {
  const file=new File(['image'],'photo.png',{type:'image/png'});
  fetch.mockResolvedValue(response({success:true,url:'/photo'})); expect(await profiles.uploadImage(file)).toBe('/photo');
  expect(fetch.mock.lastCall[1].body.get('image').name).toBe('photo.png');
  localStorage.setItem('nexussocial_token','a.b.c'); await profiles.uploadImage(file);
  expect(fetch.mock.lastCall[1].headers.Authorization).toBe('Bearer a.b.c');
  fetch.mockResolvedValue(response({error:'Upload thất bại'},false)); await expect(profiles.uploadImage(file)).rejects.toThrow('Upload thất bại');
  fetch.mockResolvedValue({ok:false,json:async()=>{throw new Error()}}); await expect(profiles.uploadImage(file)).rejects.toThrow('Tải ảnh');
});

const liveOperations=[
  ['createLiveStream',[{title:'Live'}],'','POST',{title:'Live'}], ['getActiveStreams',[],'','GET'], ['getStreamDetail',['s1'],'/s1','GET'],
  ['endLiveStream',['s1'],'/s1/end','POST'], ['postComment',['s1','Hello'],'/s1/comments','POST',{content:'Hello'}],
  ['getComments',['s1'],'/s1/comments','GET'], ['moderateFrame',['s1','data:image/png;base64,a'],'/s1/moderate-frame','POST',{frame_base64:'data:image/png;base64,a',sample_tag:'normal'}],
  ['terminateStream',['s1','violation'],'/s1/terminate','POST',{reason:'violation'}],
];
test.each(liveOperations)('%s preserves the livestream request contract and rejects HTTP failure', async(name,args,path,method,body)=>{
  expect(await live[name](...args)).toEqual({id:'new',success:true});
  expect(fetch.mock.lastCall[0]).toBe(`/api/v1/livestreams${path}`); expect(fetch.mock.lastCall[1].method||'GET').toBe(method);
  if(body) expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual(body);
  fetch.mockResolvedValue(response({detail:'Bị chặn'},false)); await expect(live[name](...args)).rejects.toThrow();
});
test.each(['', 'proxy unavailable', '{}', '{"message":"Lỗi cụ thể"}', '{"error":"Lỗi chi tiết"}'])('livestream error parsing handles %s', async(body)=>{
  localStorage.setItem('nexussocial_token','a.b.c'); fetch.mockResolvedValue(response(body,false));
  await expect(live.createLiveStream({title:'Live'})).rejects.toThrow();
  expect(fetch.mock.lastCall[1].headers.Authorization).toBe('Bearer a.b.c');
});
test('search skips blank queries, encodes Vietnamese input and fails safely', async()=>{
  expect(await searchService.search('  ')).toEqual({query:'',users:[],posts:[]}); expect(fetch).not.toHaveBeenCalled();
  localStorage.setItem('nexussocial_token','a.b.c'); fetch.mockResolvedValue(response({users:[accountFixture]}));
  expect(await searchService.search(' An Nguyễn ','users',5)).toEqual({users:[accountFixture]});
  expect(fetch.mock.lastCall[0]).toBe('/api/search?q=An%20Nguy%E1%BB%85n&type=users&limit=5');
  fetch.mockResolvedValue(response({},false)); expect(await searchService.search('An')).toEqual({query:'An',users:[],posts:[]});
  fetch.mockRejectedValue(new TypeError('offline')); expect(await searchService.search('An')).toEqual({query:'An',users:[],posts:[]});
});
const accountFixture={id:'u2',name:'An'};
test('music normalizes playable tracks, caches requests and uses offline search', async()=>{
  fetch.mockResolvedValue(response({results:[{trackId:1,trackName:'Song',artistName:'Artist',primaryGenreName:'Pop',previewUrl:'/audio',artworkUrl100:'100x100bb'},{trackId:2},{trackId:3,previewUrl:'/audio2'}]}));
  const songs=await searchMusic('contract-test-music',2);
  expect(songs).toHaveLength(2); expect(songs[0]).toMatchObject({id:'itunes-1',title:'Song',coverUrl:'300x300bb',duration:30});
  expect(songs[1]).toMatchObject({title:'Không có tiêu đề',artist:'Nghệ sĩ',category:'Pop'});
  await searchMusic('CONTRACT-TEST-MUSIC',2); expect(fetch).toHaveBeenCalledTimes(1);
  fetch.mockRejectedValue(new TypeError('offline')); expect(await searchMusic()).toEqual(STORY_MUSIC_LIBRARY);
  const song=STORY_MUSIC_LIBRARY[0]; expect(await searchMusic(song.title)).toContainEqual(song);
  expect(await searchMusic(song.artist)).toContainEqual(song); expect(await searchMusic(song.category)).toContainEqual(song);
  expect(await searchMusic('no-such-song-72934')).toEqual([]);
  fetch.mockResolvedValue(response({results:[]})); expect(await getTrendingMusic('unknown')).toEqual(expect.any(Array));
  fetch.mockResolvedValue(response({results:[{trackId:7}]})); expect(await getTrendingMusic('kpop')).toEqual(expect.any(Array));
  fetch.mockResolvedValue(response({},false)); expect(await getTrendingMusic()).toEqual(expect.any(Array));
});
