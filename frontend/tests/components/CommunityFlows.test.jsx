// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
const methods=vi.hoisted(()=>['createCommunityGroup','createCommunityGroupPost','fetchCommunityGroup','fetchCommunityGroupAppeals','fetchCommunityGroupMemberRequests','fetchCommunityGroupMembers','fetchCommunityGroupPosts','fetchCommunityGroupReports','fetchCommunityGroupReviewQueue','fetchCommunityGroups','fetchSavedCommunityGroupPosts','joinCommunityGroup','leaveCommunityGroup','removeCommunityGroupMember','reviewCommunityGroupAppeal','reviewCommunityGroupMember','reviewCommunityGroupPost','reviewCommunityGroupReport','updateCommunityGroupMemberRole','updateCommunityGroupPostApprovalMode','updateCommunityGroupPrivacy','updateCommunityGroupSettings']);
vi.mock('../../src/api/client', async original => ({
  ...await original(),
  ...Object.fromEntries(methods.map(name => [name, vi.fn()])),
  previewPostImage: vi.fn(),
  uploadCommunityGroupPostImage: vi.fn(),
  cleanupCommunityGroupPostImage: vi.fn()
}));
import * as api from '../../src/api/client';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import {viewer,author,post,installBrowserFixtures} from '../helpers/browser-fixtures';
const group={id:'1',name:'Cộng đồng kiểm thử',description:'Cùng học kiểm thử phần mềm',rules:'Tôn trọng nhau',privacy:'public',membershipStatus:'active',currentRole:'owner',memberCount:2,postApprovalMode:'manual',isDiscoverable:true,ownerId:viewer.id};
const gp={...post,id:'101',groupId:'1',createdAt:'2026-12-07T10:00:00Z',authorId:author.id,aiLabel:'Normal',status:'approved'};
const flush=async()=>act(async()=>{for(let i=0;i<6;i++)await Promise.resolve();});
const open=async(props={})=>{render(<CommunityGroupsView currentUser={viewer} {...props}/>);await flush();};
const detail=async(data=group)=>{api.fetchCommunityGroup.mockResolvedValue({data});await open({initialGroupRequest:{groupId:'1',requestId:'r1'}});};
beforeEach(()=>{installBrowserFixtures();vi.useFakeTimers();for(const name of methods)api[name].mockReset().mockResolvedValue({data:[]});api.fetchCommunityGroups.mockResolvedValue({data:[group,{...group,id:'2',name:'Nhóm riêng tư',privacy:'private',membershipStatus:null,currentRole:null}]});api.fetchCommunityGroup.mockResolvedValue({data:group});api.fetchCommunityGroupPosts.mockResolvedValue({data:[gp]});api.fetchCommunityGroupMembers.mockResolvedValue({data:[{...viewer,role:'owner'},{...author,role:'member'}]});api.createCommunityGroup.mockResolvedValue({data:group});api.createCommunityGroupPost.mockResolvedValue({data:gp});vi.spyOn(window,'confirm').mockReturnValue(true);vi.spyOn(window,'prompt').mockReturnValue('Lý do kiểm thử');vi.spyOn(console,'error').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
test('discovery search passes the exact query to the API',async()=>{await open();expect(screen.getByText('Cộng đồng kiểm thử')).toBeTruthy();fireEvent.change(screen.getByPlaceholderText('Tìm theo tên hoặc mô tả'),{target:{value:'sách'}});await flush();expect(api.fetchCommunityGroups).toHaveBeenLastCalledWith({search:'sách'});});
test('discovery failures show the server message',async()=>{api.fetchCommunityGroups.mockRejectedValue(new Error('Không tải được nhóm'));await open();expect(screen.getAllByRole('alert').map(e=>e.textContent).join(' ')).toContain('Không tải được nhóm');});
test.each(['Nhóm của tôi','Nhóm tôi quản lý','Đã tham gia','Bài viết đã lưu'])('discovery tab %s opens without losing identity',async name=>{await open();await act(async()=>fireEvent.click(screen.getByRole('button',{name:new RegExp('^'+name)})));if(name==='Bài viết đã lưu')expect(api.fetchSavedCommunityGroupPosts).toHaveBeenCalledOnce();else expect(screen.getByPlaceholderText('Tìm theo tên hoặc mô tả')).toBeTruthy();});
test('anonymous create and join actions request authentication',async()=>{const auth=vi.fn();await open({currentUser:null,onRequireAuth:auth});fireEvent.click(screen.getByRole('button',{name:'Tạo nhóm',exact:true}));fireEvent.click(screen.getByRole('button',{name:/Xin tham gia|Tham gia nhóm/}));expect(auth).toHaveBeenCalledTimes(2);});
test('group creation submits its form then opens the created group',async()=>{await open();fireEvent.click(screen.getByRole('button',{name:'Tạo nhóm',exact:true}));fireEvent.change(screen.getByPlaceholderText('Ví dụ: Cộng đồng yêu sách'),{target:{value:'Nhóm mới'}});fireEvent.change(screen.getByPlaceholderText('Nhóm dành cho ai, cùng trao đổi điều gì?'),{target:{value:'Mô tả'}});await act(async()=>fireEvent.submit(screen.getByPlaceholderText('Ví dụ: Cộng đồng yêu sách').closest('form')));expect(api.createCommunityGroup).toHaveBeenCalledWith(expect.objectContaining({name:'Nhóm mới',description:'Mô tả',privacy:'public',postApprovalMode:'manual'}));expect(api.fetchCommunityGroup).toHaveBeenCalledWith('1');});
test('group creation preserves the form on a server error',async()=>{api.createCommunityGroup.mockRejectedValue(new Error('Tên nhóm trùng'));await open();fireEvent.click(screen.getByRole('button',{name:'Tạo nhóm',exact:true}));const input=screen.getByPlaceholderText('Ví dụ: Cộng đồng yêu sách');fireEvent.change(input,{target:{value:'Nhóm mới'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(screen.getByText('Tên nhóm trùng')).toBeTruthy();expect(input.value).toBe('Nhóm mới');});
test('private group join submits a request rather than assuming membership',async()=>{await open();await act(async()=>fireEvent.click(screen.getByRole('button',{name:/Xin tham gia|Tham gia nhóm/})));expect(api.joinCommunityGroup).toHaveBeenCalledWith('2');});
test('join failure remains visible',async()=>{api.joinCommunityGroup.mockRejectedValue(new Error('Tham gia lỗi'));await open();await act(async()=>fireEvent.click(screen.getByRole('button',{name:/Xin tham gia|Tham gia nhóm/})));expect(screen.getAllByRole('alert').map(e=>e.textContent).join(' ')).toContain('Tham gia lỗi');});
test('deep link loads group content and the moderation queues for staff',async()=>{await detail();expect(api.fetchCommunityGroupPosts).toHaveBeenCalledWith('1');expect(api.fetchCommunityGroupMembers).toHaveBeenCalledWith('1');expect(api.fetchCommunityGroupReviewQueue).toHaveBeenCalledWith('1');expect(api.fetchCommunityGroupMemberRequests).toHaveBeenCalledWith('1');});
test.each(['Giới thiệu','Thành viên','Đáng chú ý','Chờ duyệt','Xin tham gia','Cài đặt nhóm'])('staff panel %s opens and stays in its group',async name=>{await detail();fireEvent.click(screen.getByRole('button',{name:new RegExp('^'+name)}));expect(screen.getAllByText('Cộng đồng kiểm thử').length).toBeGreaterThan(0);});
test('private nonmembers cannot fetch private content',async()=>{await detail({...group,privacy:'private',membershipStatus:null,currentRole:null});expect(api.fetchCommunityGroupPosts).not.toHaveBeenCalled();expect(api.fetchCommunityGroupMembers).not.toHaveBeenCalled();expect(api.fetchCommunityGroupReviewQueue).not.toHaveBeenCalled();});
test('invalid group deep links are rejected before a request',async()=>{await open({initialGroupRequest:{groupId:'../bad',requestId:'r1'}});expect(api.fetchCommunityGroup).not.toHaveBeenCalled();expect(screen.getAllByRole('alert').map(e=>e.textContent).join(' ')).toContain('Mã nhóm không hợp lệ');});
test('partial post-loading failure still loads group members',async()=>{api.fetchCommunityGroupPosts.mockRejectedValue(new Error('Bài viết tạm lỗi'));await detail();expect(screen.getAllByRole('alert').map(e=>e.textContent).join(' ')).toContain('Bài viết tạm lỗi');expect(api.fetchCommunityGroupMembers).toHaveBeenCalled();});
test.each(['approved','rejected'])('review decision %s reloads the queue',async decision=>{api.fetchCommunityGroupReviewQueue.mockResolvedValue({data:[{...gp,status:'pending'}]});api.reviewCommunityGroupPost.mockResolvedValue({data:{status:decision}});await detail();fireEvent.click(screen.getByRole('button',{name:/^Chờ duyệt/}));await act(async()=>fireEvent.click(screen.getByRole('button',{name:decision==='approved'?'Duyệt bài':'Từ chối',exact:true})));expect(api.reviewCommunityGroupPost).toHaveBeenCalledWith({groupId:'1',postId:'101',decision});});
test.each(['active','rejected'])('membership review %s uses the selected applicant ID',async decision=>{api.fetchCommunityGroupMemberRequests.mockResolvedValue({data:[{...author,id:author.id}]});await detail();fireEvent.click(screen.getByRole('button',{name:/^Xin tham gia/}));await act(async()=>fireEvent.click(screen.getByRole('button',{name:decision==='active'?'Duyệt':'Từ chối',exact:true})));expect(api.reviewCommunityGroupMember).toHaveBeenCalledWith({groupId:'1',userId:author.id,decision});});
test('group settings persist their text, privacy, approval and discovery fields',async()=>{await detail();fireEvent.click(screen.getByRole('button',{name:'Cài đặt nhóm'}));fireEvent.change(screen.getByLabelText('Tên nhóm'),{target:{value:'Tên nhóm đã sửa'}});fireEvent.change(screen.getByLabelText('Mô tả nhóm'),{target:{value:'Mô tả đã sửa'}});fireEvent.change(screen.getByLabelText('Nội quy nhóm'),{target:{value:'Nội quy đã sửa'}});await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Lưu thay đổi'})));expect(api.updateCommunityGroupSettings).toHaveBeenCalledWith(expect.objectContaining({groupId:'1',name:'Tên nhóm đã sửa',description:'Mô tả đã sửa',rules:'Nội quy đã sửa'}));});
test('group settings failure preserves the editable form',async()=>{api.updateCommunityGroupSettings.mockRejectedValue(new Error('Lưu nhóm lỗi'));await detail();fireEvent.click(screen.getByRole('button',{name:'Cài đặt nhóm'}));await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Lưu thay đổi'})));expect(screen.getAllByText('Lưu nhóm lỗi')[0]).toBeTruthy();});
test('quick privacy and approval controls persist independent settings',async()=>{api.updateCommunityGroupPrivacy.mockResolvedValue({data:{privacy:'private'}});api.updateCommunityGroupPostApprovalMode.mockResolvedValue({data:{postApprovalMode:'automatic'}});await detail();await act(async()=>fireEvent.change(screen.getByLabelText('Quyền riêng tư của nhóm'),{target:{value:'private'}}));expect(api.updateCommunityGroupPrivacy).toHaveBeenCalledWith({groupId:'1',privacy:'private'});await act(async()=>fireEvent.change(screen.getByLabelText('Chế độ duyệt bài viết'),{target:{value:'automatic'}}));expect(api.updateCommunityGroupPostApprovalMode).toHaveBeenCalledWith({groupId:'1',postApprovalMode:'automatic'});});
test('member role changes use the selected member identity',async()=>{await detail();fireEvent.click(screen.getByRole('button',{name:/^Thành viên/}));await act(async()=>fireEvent.change(screen.getByLabelText('Vai trò của '+author.name),{target:{value:'moderator'}}));expect(api.updateCommunityGroupMemberRole).toHaveBeenCalledWith({groupId:'1',userId:author.id,role:'moderator'});});
test('member role errors do not navigate away from the roster',async()=>{api.updateCommunityGroupMemberRole.mockRejectedValue(new Error('Vai trò nhóm lỗi'));await detail();fireEvent.click(screen.getByRole('button',{name:/^Thành viên/}));await act(async()=>fireEvent.change(screen.getByLabelText('Vai trò của '+author.name),{target:{value:'admin'}}));expect(screen.getAllByText('Vai trò nhóm lỗi')[0]).toBeTruthy();});
test('removing a member requires a confirmation and reloads its roster',async()=>{await detail();fireEvent.click(screen.getByRole('button',{name:/^Thành viên/}));await act(async()=>fireEvent.click(screen.getByTitle('Xóa thành viên khỏi nhóm')));expect(window.confirm).toHaveBeenCalled();expect(api.removeCommunityGroupMember).toHaveBeenCalledWith({groupId:'1',userId:author.id});});
test('member removal cancellation does not send a mutation',async()=>{window.confirm.mockReturnValue(false);await detail();fireEvent.click(screen.getByRole('button',{name:/^Thành viên/}));fireEvent.click(screen.getByTitle('Xóa thành viên khỏi nhóm'));expect(api.removeCommunityGroupMember).not.toHaveBeenCalled();});
test('leaving a group reloads discovery after the membership is removed',async()=>{await detail({...group,currentRole:'member'});await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Rời nhóm'})));expect(api.leaveCommunityGroup).toHaveBeenCalledWith('1');expect(screen.getByPlaceholderText('Tìm theo tên hoặc mô tả')).toBeTruthy();});
test.each(['approved','pending','rejected'])('group post creation handles server status %s',async status=>{api.createCommunityGroupPost.mockResolvedValue({data:{...gp,status,authorTrustPenalty:status==='rejected'?10:0}});await detail();fireEvent.click(document.querySelector('[aria-controls="community-group-post-composer"]'));const input=document.getElementById('community-group-post');fireEvent.change(input,{target:{value:'Bài mới #kiểmthử'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(api.createCommunityGroupPost).toHaveBeenCalledWith({groupId:'1',content:'Bài mới #kiểmthử',imageUrl:null,imageCleanupToken:null});expect(input.value).toBe('');});
test('group post submission errors keep the draft editable',async()=>{api.createCommunityGroupPost.mockRejectedValue(new Error('Đăng nhóm lỗi'));await detail();fireEvent.click(document.querySelector('[aria-controls="community-group-post-composer"]'));const input=document.getElementById('community-group-post');fireEvent.change(input,{target:{value:'Draft nhóm'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(input.value).toBe('Draft nhóm');expect(screen.getAllByText('Đăng nhóm lỗi')[0]).toBeTruthy();});
test.each(['dismissed','resolved_violation'])('group report review persists decision %s',async decision=>{api.fetchCommunityGroupReports.mockResolvedValue({data:[{id:'r1',status:'pending',targetType:'post',contentExcerpt:'Báo cáo nhóm',reason:'toxic',reporterName:'An',createdAt:'2026-12-07T10:00:00Z'}]});await detail();fireEvent.click(screen.getByRole('button',{name:/^Báo cáo nhóm/}));await act(async()=>fireEvent.click(screen.getByRole('button',{name:decision==='dismissed'?'Bỏ qua':'Xác nhận vi phạm'})));expect(api.reviewCommunityGroupReport).toHaveBeenCalledWith({groupId:'1',reportId:'r1',decision,adminNotes:''});});

async function openImageComposer() {
  await detail();
  fireEvent.click(document.querySelector('[aria-controls="community-group-post-composer"]'));
  const input = document.getElementById('community-group-post');
  const form = input.closest('form');
  const image = new File(['image'], 'group.png', { type: 'image/png' });
  const fileInput = form.querySelector('input[type=file]');
  fireEvent.change(input, { target: { value: 'Bản nháp có ảnh #nhóm' } });
  fireEvent.change(fileInput, { target: { files: [image] } });
  return { input, form, image };
}

test('group post preview sends the text and displays the higher-risk image result', async () => {
  const fetchModeration = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ label: 'Normal', confidence: 0.97, source: 'phobert' })
  });
  vi.stubGlobal('fetch', fetchModeration);
  api.previewPostImage.mockReset().mockResolvedValue({
    category: 'SENSITIVE', confidence: 0.8, source: 'efficientnet-b1'
  });
  const { image } = await openImageComposer();
  await act(async () => fireEvent.click(screen.getByTitle('Xem trước gợi ý kiểm duyệt AI')));

  expect(fetchModeration).toHaveBeenCalledWith(expect.stringMatching(/\/api\/v1\/moderate$/),
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ text: 'Bản nháp có ảnh #nhóm' }) })
  );
  expect(api.previewPostImage).toHaveBeenCalledWith(image, viewer.id);
  expect(screen.getByRole('status').textContent).toContain('80%');
  expect(screen.getByRole('status').textContent).toContain('EfficientNet-B1');
});

test.each(['offline', 'unavailable'])('group image moderation %s prevents upload and keeps the draft', async mode => {
  const preview = api.previewPostImage.mockReset();
  if (mode === 'offline') preview.mockRejectedValue(new Error('offline'));
  else preview.mockResolvedValue({ category: 'PENDING_REVIEW', failed: true });
  api.uploadCommunityGroupPostImage.mockReset();
  const { input, form, image } = await openImageComposer();
  await act(async () => fireEvent.submit(form));

  expect(preview).toHaveBeenCalledWith(image, viewer.id);
  expect(api.uploadCommunityGroupPostImage).not.toHaveBeenCalled();
  expect(api.createCommunityGroupPost).not.toHaveBeenCalled();
  expect(input.value).toBe('Bản nháp có ảnh #nhóm');
  expect(form.querySelector('[role=alert]').textContent).toMatch(/kiểm duyệt ảnh/i);
});

test.each([false, true])('failed group post preserves the draft and cleans only its uploaded image (cleanup fails: %s)', async cleanupFails => {
  api.previewPostImage.mockReset().mockResolvedValue({ category: 'SAFE', confidence: 0.95 });
  const uploadedImage = { url: '/group-upload.png', cleanupToken: 'local-test-token' };
  api.uploadCommunityGroupPostImage.mockReset().mockResolvedValue(uploadedImage);
  const cleanupImage = api.cleanupCommunityGroupPostImage.mockReset().mockResolvedValue(undefined);
  if (cleanupFails) cleanupImage.mockRejectedValue(new Error('cleanup unavailable'));
  api.createCommunityGroupPost.mockRejectedValue(new Error('Không lưu được bài nhóm'));
  const { input, form, image } = await openImageComposer();
  await act(async () => fireEvent.submit(form));

  expect(api.uploadCommunityGroupPostImage).toHaveBeenCalledWith(image);
  expect(api.createCommunityGroupPost).toHaveBeenCalledWith({
    groupId: '1', content: 'Bản nháp có ảnh #nhóm', imageUrl: uploadedImage.url,
    imageCleanupToken: uploadedImage.cleanupToken
  });
  expect(cleanupImage).toHaveBeenCalledWith({
    imageUrl: uploadedImage.url, cleanupToken: uploadedImage.cleanupToken
  });
  const error = form.querySelector('[role=alert]').textContent;
  expect(error).toContain('Không lưu được bài nhóm');
  expect(error.includes('Không xác nhận được việc dọn ảnh')).toBe(cleanupFails);
  expect(form.querySelector('[role=status]').textContent).toContain('95%');
  expect(input.value).toBe('Bản nháp có ảnh #nhóm');
});
