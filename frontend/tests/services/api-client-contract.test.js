// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as api from '../../src/api/client';

const group = {groupId:'g /1',postId:'p /2',commentId:'c /3',userId:'u /4'};
const gp='/api/groups/g%20%2F1', pp=`${gp}/posts/p%20%2F2`;
const cases=[
  ['fetchPosts',[], '/api/posts','GET'],
  ['fetchCommunityGroups',[{search:'  An  '}],'/api/groups?search=An','GET'],
  ['createCommunityGroup',[{name:'Group',privacy:'private'}],'/api/groups','POST',{name:'Group',privacy:'private'}],
  ['updateCommunityGroupPostApprovalMode',[{...group,postApprovalMode:'auto'}],`${gp}/post-approval-mode`,'PUT',{postApprovalMode:'auto'}],
  ['fetchCommunityGroup',[group.groupId],gp,'GET'], ['joinCommunityGroup',[group.groupId],`${gp}/join`,'POST',{}],
  ['leaveCommunityGroup',[group.groupId],`${gp}/leave`,'POST',{}], ['fetchCommunityGroupPosts',[group.groupId],`${gp}/posts`,'GET'],
  ['fetchCommunityGroupPostComments',[group],`${pp}/comments`,'GET'], ['fetchCommunityGroupPostReactions',[group],`${pp}/reactions`,'GET'],
  ['createCommunityGroupPostComment',[{...group,content:'Reply'}],`${pp}/comments`,'POST',{content:'Reply',parentId:null,imageUrl:null,imageCleanupToken:null}],
  ['updateCommunityGroupPostReaction',[{...group,type:'love',action:'set'}],`${pp}/reaction`,'PUT',{type:'love',action:'set'}],
  ['updateCommunityGroupCommentReaction',[{...group,action:'remove'}],`${pp}/comments/c%20%2F3/reaction`,'PUT',{type:null,action:'remove'}],
  ['shareCommunityGroupPost',[group],`${pp}/share`,'POST',{}],
  ['createCommunityGroupPost',[{...group,content:'Hello'}],`${gp}/posts`,'POST',{content:'Hello',imageUrl:null,imageCleanupToken:null}],
  ['updateCommunityGroupPost',[{...group,content:'Edited'}],pp,'PUT',{content:'Edited',imageUrl:null,imageCleanupToken:null}],
  ['deleteCommunityGroupPost',[group],pp,'DELETE',{reason:''}], ['toggleSaveCommunityGroupPost',[group],`${pp}/save`,'POST',{}],
  ['fetchSavedCommunityGroupPosts',[],'/api/groups/saved','GET'],
  ['createCommunityGroupReport',[{...group,targetType:'post',targetId:'p1',reason:'toxic'}],`${gp}/reports`,'POST',{targetType:'post',targetId:'p1',parentPostId:null,reason:'toxic',details:''}],
  ['fetchCommunityGroupReports',[group.groupId],`${gp}/reports`,'GET'],
  ['reviewCommunityGroupReport',[{...group,reportId:'r1',decision:'dismiss'}],`${gp}/reports/r1/review`,'POST',{decision:'dismiss',adminNotes:''}],
  ['createCommunityGroupPostAppeal',[{...group,appealReason:'Context'}],`${pp}/appeal`,'POST',{appealReason:'Context'}],
  ['fetchCommunityGroupAppeals',[group.groupId],`${gp}/appeals`,'GET'],
  ['reviewCommunityGroupAppeal',[{...group,appealId:'a1',decision:'approve'}],`${gp}/appeals/a1/review`,'POST',{decision:'approve',adminNotes:''}],
  ['fetchCommunityGroupReviewQueue',[group.groupId],`${gp}/review-queue`,'GET'],
  ['reviewCommunityGroupPost',[{...group,decision:'reject'}],`${pp}/review`,'POST',{decision:'reject',reason:''}],
  ['fetchCommunityGroupMembers',[group.groupId],`${gp}/members`,'GET'], ['fetchCommunityGroupMemberRequests',[group.groupId],`${gp}/member-requests`,'GET'],
  ['reviewCommunityGroupMember',[{...group,decision:'approve'}],`${gp}/member-requests/u%20%2F4/review`,'POST',{decision:'approve'}],
  ['updateCommunityGroupMemberRole',[{...group,role:'moderator'}],`${gp}/members/u%20%2F4/role`,'PUT',{role:'moderator'}],
  ['removeCommunityGroupMember',[group],`${gp}/members/u%20%2F4`,'DELETE'],
  ['updateCommunityGroupPrivacy',[{...group,privacy:'public'}],`${gp}/privacy`,'PUT',{privacy:'public'}],
  ['updateCommunityGroupSettings',[{...group,name:'New',privacy:'public'}],`${gp}/settings`,'PUT',{name:'New',privacy:'public'}],
  ['togglePinCommunityGroupPost',[{...group,isPinned:1}],`${pp}/pin`,'PUT',{isPinned:true}],
  ['fetchTrendingHashtags',[],'/api/hashtags/trending?limit=5','GET'], ['fetchHashtagPosts',[{tag:'#Việt'}],'/api/hashtags/Vi%E1%BB%87t/posts?page=1&limit=20','GET'],
  ['fetchPostById',[{postId:'post-12'}],'/api/posts/12','GET'],
  ['createPost',[{content:'Hello',imageUrl:null}],'/api/posts','POST',{content:'Hello',imageUrl:null,videoUrl:null,videoThumbnailUrl:null,videoDurationSeconds:null,videoWidth:null,videoHeight:null,privacy:'public',forcePost:false}],
  ['updatePost',[{postId:'p1',content:'Edited'}],'/api/posts/p1','PUT',{content:'Edited'}],
  ['deletePost',[{postId:'p1'}],'/api/posts/p1','DELETE'],
  ['createComment',[{postId:'p1',content:'Reply'}],'/api/posts/p1/comments','POST',{parentId:null,content:'Reply',imageUrl:null,forceComment:false}],
  ['updateComment',[{postId:'p1',commentId:'c1',content:'Edit'}],'/api/posts/p1/comments/c1','PUT',{content:'Edit',forceComment:false}],
  ['updatePostReaction',[{postId:'p1',type:'love'}],'/api/posts/p1/reaction','PUT',{type:'love',action:'set'}],
  ['fetchPostReactions',[{postId:'p1'}],'/api/posts/p1/reactions','GET'],
  ['updateCommentReaction',[{postId:'p1',commentId:'c1'}],'/api/posts/p1/comments/c1/reaction','PUT',{type:null,action:'remove'}],
  ['toggleSavePostApi',['p1'],'/api/posts/p1/save','POST'], ['togglePinPostApi',['p1',false],'/api/posts/p1/pin','PUT',{isPinned:false}], ['fetchSavedPostsApi',[],'/api/posts/saved','GET'],
  ['cleanupCommunityGroupPostImage',[{imageUrl:'/img',cleanupToken:'signed'}],'/api/upload/cleanup','POST',{imageUrl:'/img',cleanupToken:'signed'}],
  ['fetchPendingImageModeration',[],'/api/admin/image-moderation/pending?type=all&page=1&limit=100','GET'],
  ['fetchImageAppealQueue',[],'/api/admin/image-moderation/appeals?type=all&page=1&limit=100','GET'],
  ['reviewImageModeration',[{contentType:'post',id:'p1',decision:'approve'}],'/api/admin/image-moderation/post/p1/decide','POST',{stage:'first',decision:'safe'}],
  ['appealPostModeration',[{postId:'p1'}],'/api/posts/p1/appeal','POST'], ['appealCommentModeration',[{postId:'p1',commentId:'c1'}],'/api/posts/p1/comments/c1/appeal','POST'],
  ['sharePost',[{postId:'p1'}],'/api/posts/p1/share','POST',{content:''}],
  ['fetchNotifications',[],'/api/notifications?limit=30&offset=0&filter=all','GET'], ['fetchUnreadNotificationsCount',[],'/api/notifications/unread-count','GET'],
  ['markNotificationAsRead',[{notificationId:'n1'}],'/api/notifications/n1/read','PATCH'], ['markAllNotificationsAsRead',[{}],'/api/notifications/read-all','PATCH'],
  ['deleteNotificationApi',[{notificationId:'n1'}],'/api/notifications/n1','DELETE'], ['clearReadNotificationsApi',[{}],'/api/notifications/read','DELETE'],
  ['fetchUsersList',[],'/api/users?search=&role=all&page=1&limit=10','GET'],
  ['updateUserRoleApi',[{targetUserId:'u2',newRole:'MODERATOR'}],'/api/users/u2/role','PATCH',{role:'MODERATOR'}],
  ['updateUserVerificationApi',[{targetUserId:'u2',isVerified:true}],'/api/users/u2/verification','PATCH',{isVerified:true}],
  ['updateUserTrustScoreApi',[{targetUserId:'u2',trustScore:80}],'/api/users/u2/trust-score','PATCH',{trustScore:80,reason:''}],
  ['updateUserSanctionApi',[{targetUserId:'u2',action:'ban'}],'/api/users/u2/sanction','POST',{action:'ban',durationDays:null,reason:''}],
  ['createReportApi',[{reporter:{id:'u2'},reason:'toxic'}],'/api/reports','POST',{reporter:{id:'u2'},reason:'toxic'}], ['fetchReportsList',[],'/api/reports','GET'],
  ['resolveReportApi',[{reportId:'r1',status:'dismissed'}],'/api/reports/r1','PATCH',{status:'dismissed'}], ['fetchAppealsList',[],'/api/appeals','GET'],
  ['createAppealApi',[{user:{id:'u2'},appealReason:'Context'}],'/api/appeals','POST',{user:{id:'u2'},appealReason:'Context'}],
  ['resolveAppealApi',[{appealId:'a1',status:'approved'}],'/api/appeals/a1','PATCH',{status:'approved'}],
  ['fetchAiOverridesList',[],'/api/admin/ai-overrides','GET'], ['createAiOverrideApi',[{data:{newLabel:'Normal'}}],'/api/admin/override-ai-label','POST',{newLabel:'Normal'}],
  ['fetchUserTrustHistory',['u2'],'/api/users/u2/trust-history','GET'], ['fetchStories',[],'/api/stories/feed','GET'],
  ['createStoryApi',[{}],'/api/stories','POST',{storyType:'image',mediaUrl:null,textContent:null,backgroundStyle:null,privacy:'public',forcePost:false,videoDurationSeconds:null,videoWidth:null,videoHeight:null,videoThumbnailUrl:null}],
  ['fetchStoryByIdApi',['s1'],'/api/stories/s1','GET'], ['fetchUserStoriesApi',['00000000-0000-4000-8000-000000000002'],'/api/stories/user/00000000-0000-4000-8000-000000000002','GET'],
  ['viewStoryApi',['s1'],'/api/stories/s1/view','POST'], ['fetchStoryViewersApi',['s1'],'/api/stories/s1/viewers','GET'],
  ['reactToStoryApi',['s1'],'/api/stories/s1/reactions','POST',{reactionType:'like'}],
  ['interactStoryWidgetApi',['s1',{widgetType:'poll',stickerId:'poll-1',option:'A'}],'/api/stories/s1/interact','POST',{widgetType:'poll',stickerId:'poll-1',option:'A'}],
  ['deleteStoryApi',['s1'],'/api/stories/s1','DELETE'], ['fetchStoryArchiveApi',[],'/api/stories/my-archive?limit=50&offset=0','GET'],
];
const payload={success:true,data:[{id:'result'}]};
beforeEach(()=>{
  localStorage.clear(); vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>payload}));
  vi.spyOn(console,'error').mockImplementation(()=>{});
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
test.each(cases)('%s preserves the API contract for %s',async(name,args,path,method,body)=>{
  expect(await api[name](...args)).toEqual(payload);
  const [url,options]=fetch.mock.lastCall; expect(url).toBe(path); expect(options.method||'GET').toBe(method);
  if(body!==undefined) expect(JSON.parse(options.body)).toEqual(body);
});
test.each(cases)('%s propagates a backend rejection for %s',async(name,args)=>{
  fetch.mockResolvedValue({ok:false,status:403,json:async()=>({message:'Không có quyền'})});
  await expect(api[name](...args)).rejects.toMatchObject({status:403,message:'Không có quyền'});
});
test('all requests attach the current JWT and handle expired sessions without swallowing the error',async()=>{
  localStorage.setItem('nexussocial_token','signed-token');localStorage.setItem('nexussocial_current_user',JSON.stringify({id:'owner'}));
  await api.fetchPosts();expect(fetch.mock.lastCall[1].headers).toMatchObject({Authorization:'Bearer signed-token','x-user-id':'owner'});
  await api.fetchPosts({userId:'viewer'});expect(fetch.mock.lastCall[1].headers['x-user-id']).toBe('viewer');
  const expired=vi.fn();window.addEventListener('wings:session-expired',expired);
  fetch.mockResolvedValue({ok:false,status:401,json:async()=>({})});await expect(api.fetchPosts()).rejects.toMatchObject({status:401});expect(expired).toHaveBeenCalledOnce();
  window.removeEventListener('wings:session-expired',expired);
  localStorage.setItem('nexussocial_current_user','{');fetch.mockResolvedValue({ok:true,json:async()=>payload});await api.fetchPosts();expect(fetch.mock.lastCall[1].headers['x-user-id']).toBeUndefined();
  fetch.mockResolvedValue({ok:false,status:500,json:async()=>{throw new SyntaxError('HTML')}});await expect(api.fetchPosts()).rejects.toMatchObject({status:500,message:'Yêu cầu thất bại'});
});
test('post edits, reactions and review decisions preserve explicitly supplied options',async()=>{
  await api.updatePost({postId:'p1',privacy:'friends',content:'Edit',forcePost:true});expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({privacy:'friends',content:'Edit',forcePost:true});
  await api.updatePost({postId:'p1',privacy:'only_me'});expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({privacy:'only_me'});
  await api.updatePostReaction({postId:'p1'});expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({type:null,action:'remove'});
  await api.updateCommentReaction({postId:'p1',commentId:'c1',type:'love',action:'set'});expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({type:'love',action:'set'});
  await api.togglePinPostApi('p1');expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({});
  await api.reviewImageModeration({contentType:'comment',id:2,decision:'reject'});expect(JSON.parse(fetch.mock.lastCall[1].body).decision).toBe('violence');
  await api.reviewImageModeration({contentType:'post',id:2,decision:'nsfw'});expect(JSON.parse(fetch.mock.lastCall[1].body).decision).toBe('nsfw');
});
test('group feed only recommends approved posts from visible groups, searches and sorts newest first',async()=>{
  fetch.mockImplementation(async(url)=>({ok:true,json:async()=>url==='/api/groups'?{data:[{id:1,name:'UTC',membershipStatus:'active'},{id:2,name:'Public',privacy:'public'},{id:3,privacy:'private'}]}:{data:[{id:url,content:'An',status:'approved',createdAt:url.includes('/1/')?'2026-01-01':'2026-02-01'},{id:'pending',status:'pending'}]}}));
  expect((await api.fetchCommunityGroupFeed()).data).toHaveLength(1);
  const found=await api.fetchCommunityGroupFeed({search:'An'});expect(found.data).toHaveLength(2);expect(found.data[0]).toMatchObject({groupName:'Public',canInteract:false});
  expect((await api.fetchCommunityGroupFeed({search:'unknown'})).data).toEqual([]);
  fetch.mockResolvedValue({ok:true,json:async()=>({})});expect((await api.fetchCommunityGroupFeed()).data).toEqual([]);
});
test('media uploads send multipart fields, return assets and reject unusable responses',async()=>{
  const file=new File(['media'],'photo.png',{type:'image/png'});localStorage.setItem('nexussocial_token','signed-token');
  fetch.mockResolvedValue({ok:true,json:async()=>({success:true,url:'/asset',cleanupToken:'ticket',data:{decision:'safe'}})});
  expect(await api.uploadPostImage(file)).toBe('/asset');expect(fetch.mock.lastCall[1].body.get('image').name).toBe('photo.png');
  expect(await api.uploadCommunityGroupPostImage(file)).toEqual({url:'/asset',cleanupToken:'ticket'});
  expect(await api.previewPostImage(file,'u1')).toEqual({decision:'safe'});
  expect(await api.uploadPostVideo(file,{durationSeconds:2,width:640,height:480})).toMatchObject({url:'/asset'});expect(fetch.mock.lastCall[1].body.get('width')).toBe('640');
  expect(await api.uploadStoryMedia(file,{durationSeconds:2,width:640,height:480})).toMatchObject({url:'/asset',mediaType:'image',width:640});
  fetch.mockResolvedValue({ok:false,json:async()=>({error:'Không thể tải'})});await expect(api.uploadPostImage(file)).rejects.toThrow('Không thể tải');
  await expect(api.uploadPostVideo(file)).rejects.toThrow('Không thể tải');await expect(api.previewPostImage(file)).rejects.toThrow();
});
test('story image fallback works offline while video upload failures remain visible',async()=>{
  fetch.mockRejectedValue(new TypeError('Failed to fetch'));const image=new File(['image'],'p.png',{type:'image/png'});
  expect(await api.uploadStoryMedia(image)).toMatchObject({url:expect.stringMatching(/^data:image\/png;base64,/),mediaType:'image'});
  const video=new File(['video'],'v.mp4',{type:'video/mp4'});await expect(api.uploadStoryMedia(video)).rejects.toThrow('Kết nối mạng');
  fetch.mockResolvedValue({ok:false,json:async()=>({message:'Video quá lớn'})});await expect(api.uploadStoryMedia(video)).rejects.toThrow('Video quá lớn');
  expect(await api.uploadStoryMedia(image)).toMatchObject({mediaType:'image'});
});
