// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/api/client',async original=>({...await original(),fetchPendingImageModeration:vi.fn(),fetchImageAppealQueue:vi.fn(),reviewImageModeration:vi.fn()}));
vi.mock('../../src/utils/exportUtils',async original=>({...await original(),exportOverrideLogsToExcel:vi.fn().mockReturnValue(true),exportOverrideLogsToCSV:vi.fn().mockReturnValue(true)}));
import * as api from '../../src/api/client';
import * as exports from '../../src/utils/exportUtils';
import ModeratorView from '../../src/components/ModeratorView';
import {viewer,author,post,installBrowserFixtures} from '../helpers/browser-fixtures';
const appeal={id:'a1',contentId:'101',contentType:'post',originalText:'Nội dung cần minh oan',aiPredictedLabel:'Toxic',appealReason:'Sai ngữ cảnh',status:'pending',user:author,createdAt:'2026-12-07'};
const report={id:'r1',targetId:'101',targetType:'post',targetAuthor:author,reporter:viewer,contentExcerpt:'Nội dung bị báo cáo',reason:'toxic',textLabel:'Normal',status:'pending',createdAt:'2026-12-07'};
const log={id:'o1',rawText:'Nhãn AI đã sửa',originalAiLabel:'Toxic',correctedLabel:'Normal',contentType:'post',adminName:'Admin',overrideReason:'Sai ngữ cảnh',createdAt:'2026-12-07'};
const flush=async()=>act(async()=>{for(let i=0;i<4;i++)await Promise.resolve();});
const open=async(props={})=>{render(<ModeratorView currentUser={{...viewer,role:'moderator'}} appeals={[appeal]} reports={[report]} aiOverrides={[log]} posts={[{...post,isHidden:true,comments:[{id:'201',author,content:'Bình luận bị ẩn',isHidden:true}]}]} {...props}/>);await flush();};
beforeEach(()=>{installBrowserFixtures();vi.useFakeTimers();api.fetchPendingImageModeration.mockReset().mockResolvedValue({data:[]});api.fetchImageAppealQueue.mockReset().mockResolvedValue({data:[]});api.reviewImageModeration.mockReset().mockResolvedValue({success:true});exports.exportOverrideLogsToExcel.mockClear();exports.exportOverrideLogsToCSV.mockClear();vi.spyOn(window,'alert').mockImplementation(()=>{});vi.spyOn(window,'open').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
test('appeals can be searched by original content or author',async()=>{await open();const input=screen.getByPlaceholderText('Tìm theo nội dung, tác giả...');fireEvent.change(input,{target:{value:'Không có'}});expect(screen.queryByText('Giải trình: Sai ngữ cảnh')).toBeNull();fireEvent.change(input,{target:{value:author.name}});expect(screen.getByText('Giải trình: Sai ngữ cảnh')).toBeTruthy();});
test.each(['approved','rejected'])('appeal resolution %s is explicitly confirmed',async status=>{const resolve=vi.fn().mockResolvedValue();await open({onResolveAppeal:resolve});fireEvent.click(screen.getByRole('button',{name:'Xử lý khiếu nại'}));if(status==='rejected')fireEvent.click(screen.getByText('Từ chối khiếu nại (Bác bỏ)'));fireEvent.change(document.querySelector('form textarea'),{target:{value:'Đã xem xét'}});fireEvent.submit(document.querySelector('form'));await act(async()=>fireEvent.click(screen.getByRole('button',{name:status==='approved'?'Xác nhận chấp nhận khiếu nại':'Xác nhận từ chối khiếu nại'})));expect(resolve).toHaveBeenCalledWith('a1',expect.objectContaining({status}));});
test('conflicting appeal decisions show a stale-decision message',async()=>{await open({onResolveAppeal:vi.fn().mockRejectedValue(Object.assign(Error('conflict'),{status:409}))});fireEvent.click(screen.getByRole('button',{name:'Xử lý khiếu nại'}));fireEvent.submit(document.querySelector('form'));await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Xác nhận chấp nhận khiếu nại'})));expect(screen.getByText('Khiếu nại này đã được người khác xử lý trước đó.')).toBeTruthy();});
test('manual refresh reloads external data and both image queues',async()=>{const refresh=vi.fn().mockResolvedValue();await open({onRefresh:refresh});await act(async()=>fireEvent.click(screen.getByTitle('Tải lại toàn bộ dữ liệu mới nhất từ CSDL PostgreSQL')));expect(refresh).toHaveBeenCalledOnce();expect(api.fetchPendingImageModeration).toHaveBeenCalledTimes(2);expect(api.fetchImageAppealQueue).toHaveBeenCalledTimes(2);});
test('hidden posts can be restored through the parent handler',async()=>{const unhide=vi.fn();vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);await open({onUnhidePost:unhide});fireEvent.click(screen.getByRole('button',{name:/Nội dung bị ẩn/}));fireEvent.click(screen.getByRole('button',{name:'Khôi phục bài viết'}));expect(unhide).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:'Khôi phục bài viết'}));expect(unhide).toHaveBeenCalledWith('101');});
test('hidden comment tab shows concealed comments with their author',async()=>{await open();fireEvent.click(screen.getByRole('button',{name:/Nội dung bị ẩn/}));fireEvent.click(screen.getByRole('button',{name:/^Bình luận/}));expect(screen.getByText(/Bình luận bị ẩn/)).toBeTruthy();});
test.each(['Normal','Toxic','Hate Speech','Violence','Unknown'])('appeal label %s remains readable in the queue',async label=>{await open({appeals:[{...appeal,aiPredictedLabel:label}]});expect(screen.getAllByText(new RegExp(label)).length).toBeGreaterThan(0);});
test('report review passes the decision and notes to its parent',async()=>{const resolve=vi.fn().mockResolvedValue();await open({onResolveReport:resolve});fireEvent.click(screen.getByRole('button',{name:/^Báo cáo/}));fireEvent.click(screen.getByRole('button',{name:/Xử lý báo cáo|Thẩm định/}));fireEvent.submit(document.querySelector('form'));await flush();expect(resolve).toHaveBeenCalledWith('r1',expect.objectContaining({status:'dismissed'}));});
test.each(['first','final'])('image %s review submits the selected decision and removes the queue item',async stage=>{const item={id:'img1',type:'post',imageUrl:'/held.png',author,content:'Ảnh cần duyệt',createdAt:'2026-12-07',status:'pending_review'};(stage==='first'?api.fetchPendingImageModeration:api.fetchImageAppealQueue).mockResolvedValue({data:[item]});await open();fireEvent.click(screen.getByRole('button',{name:stage==='first'?/^Duyệt ảnh/:/^Duyệt khiếu nại/}));await act(async()=>fireEvent.click(screen.getByRole('button',{name:'An toàn'})));expect(api.reviewImageModeration).toHaveBeenCalledWith({userId:viewer.id,contentType:'post',id:'img1',stage,decision:'safe'});expect(screen.queryByText('Ảnh cần duyệt')).toBeNull();});
test('image queue load failure is surfaced to the moderator',async()=>{api.fetchPendingImageModeration.mockRejectedValue(new Error('offline'));await open();expect(screen.getAllByText(/Không thể tải|Không tải/).length).toBeGreaterThan(0);});
test.each(['exportOverrideLogsToCSV','exportOverrideLogsToExcel'])('selected override rows export via %s',async method=>{await open();fireEvent.click(screen.getByRole('button',{name:/Nhật ký gán nhãn/}));const title=method.endsWith('CSV')?'Xuất file định dạng CSV UTF-8 BOM':'Xuất trực tiếp file Excel (.xlsx) chuẩn cột A -> I';fireEvent.click(screen.getByTitle(title));expect(exports[method]).toHaveBeenCalled();});

test('exports only the selected direction and source after changing filters', async () => {
  await open({ aiOverrides: [
    { ...log, source: 'appeal' },
    { ...log, id: 'o2', originalAiLabel: 'Normal', correctedLabel: 'Toxic', source: 'report' },
    { ...log, id: 'o3', source: 'report' },
  ] });
  fireEvent.click(screen.getByRole('button', { name: /Nhật ký gán nhãn/ }));
  fireEvent.click(screen.getByText('Chọn tất cả đang lọc'));
  const select = (name, value) => fireEvent.change(screen.getByLabelText(name, { selector: 'select' }), { target: { value } });
  select(/Nhãn AI ban đầu/, 'toxic');
  select(/Nhãn đã duyệt/, 'normal');
  fireEvent.click(screen.getByText('Xuất CSV (2)'));
  expect(exports.exportOverrideLogsToCSV.mock.lastCall[0].map(row => row.id)).toEqual(['o1', 'o3']);
  select(/^Nguồn/, 'Khiếu nại');
  fireEvent.click(screen.getByText('Xuất Excel (1)'));
  expect(exports.exportOverrideLogsToExcel.mock.lastCall[0].map(row => row.id)).toEqual(['o1']);
});
