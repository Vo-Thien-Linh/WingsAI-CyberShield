// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AiModerationModal from '../../src/components/AiModerationModal';
import AppealModal from '../../src/components/AppealModal';
import ReportModal from '../../src/components/ReportModal';
import AppealResolutionModal from '../../src/components/AppealResolutionModal';
import ReportResolutionModal from '../../src/components/ReportResolutionModal';

beforeEach(()=>{ vi.stubGlobal('fetch',vi.fn()); });
afterEach(()=>{ cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const user={id:'u1',name:'An',avatar:'/avatar'};
const target={targetType:'post',targetId:'p1',contentExcerpt:'Nội dung được báo cáo',targetAuthor:{name:'Bình',username:'binh'}};

test('reopening moderation dialogs clears the draft from the previous case', () => {
  const submit = vi.fn();
  const props = { onClose: vi.fn(), onSubmit: submit, onResolve: submit };
  const first = { ...target, id: 'first', status: 'pending' };
  const second = { ...target, id: 'second', status: 'resolved_violation', newLabel: 'Toxic', adminNotes: 'Ghi chú lần trước' };
  const reportView = render(<ReportResolutionModal isOpen report={first} {...props} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Nháp báo cáo' } });
  reportView.rerender(<ReportResolutionModal isOpen={false} report={first} {...props} />);
  reportView.rerender(<ReportResolutionModal isOpen report={second} {...props} />);
  expect(screen.getByRole('textbox').value).toBe(second.adminNotes);
  reportView.unmount();

  const appealView = render(<AppealResolutionModal isOpen appeal={first} {...props} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Nháp khiếu nại' } });
  appealView.rerender(<AppealResolutionModal isOpen appeal={second} {...props} />);
  expect(screen.getByRole('textbox').value).toBe('');
});

test.each(['Normal','Toxic','Hate Speech','Violence','Other'])('AI preview displays the returned %s decision',async(label)=>{
  fetch.mockResolvedValue({ok:true,json:async()=>({label,confidence:0.95,action:'allow',latency_ms:12,cooldown_seconds:0})});
  const onClose=vi.fn();render(<AiModerationModal isOpen onClose={onClose}/>);
  expect(screen.getByRole('button',{name:'Phân tích kiểm duyệt AI'}).disabled).toBe(true);
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'Nội dung mẫu'}});
  fireEvent.click(screen.getByRole('button',{name:'Phân tích kiểm duyệt AI'}));
  expect(await screen.findByText(label)).toBeTruthy(); expect(screen.getByText('95.0%')).toBeTruthy();
  expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({text:'Nội dung mẫu'});
  fireEvent.click(screen.getAllByRole('button')[0]);expect(onClose).toHaveBeenCalledOnce();
});
test.each([['Chúc một ngày vui','Normal'],['Đồ ngu','Toxic'],['Tao đánh mày','Violence']])('AI preview identifies fallback mode when unavailable: %s',async(text,label)=>{
  fetch.mockResolvedValue({ok:false}); render(<AiModerationModal isOpen onClose={vi.fn()}/>);
  fireEvent.change(screen.getByRole('textbox'),{target:{value:text}});fireEvent.click(screen.getByRole('button',{name:'Phân tích kiểm duyệt AI'}));
  expect(await screen.findByText('Mô phỏng (FastAPI chưa mở)')).toBeTruthy();expect(screen.getByText(label)).toBeTruthy();
  if(label!=='Normal')expect(screen.getByRole('textbox').disabled).toBe(true);
});
test('AI preview samples can be selected and the cooldown ends after the supplied time',async()=>{
  fetch.mockResolvedValue({ok:true,json:async()=>({label:'Violence',confidence:1,action:'hide',cooldown_seconds:1})});
  render(<AiModerationModal isOpen onClose={vi.fn()}/>);
  fireEvent.click(screen.getByRole('button',{name:/Hôm nay trời đẹp/}));expect(screen.getByRole('textbox').value).toContain('Hôm nay');
  fireEvent.click(screen.getByRole('button',{name:'Phân tích kiểm duyệt AI'}));await screen.findByText('Violence');
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,1100));});
  expect(screen.getByRole('button',{name:'Phân tích kiểm duyệt AI'}).disabled).toBe(false);
});
test.each([['post',false],['comment',false],['message',true],['unknown',false]])('report submission preserves target and protects private content for %s',async(type,privateContent)=>{
  vi.useFakeTimers();const onSubmitReport=vi.fn(),onClose=vi.fn();
  render(<ReportModal isOpen onClose={onClose} target={{...target,targetType:type,contentExcerpt:'Liên hệ an@example.com hoặc 0912345678'}} currentUser={user} onSubmitReport={onSubmitReport}/>);
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'  Ngữ cảnh  '}});fireEvent.submit(document.querySelector('form'));
  expect(onSubmitReport).toHaveBeenCalledOnce();const report=onSubmitReport.mock.calls[0][0];
  expect(report).toMatchObject({targetId:'p1',targetType:type,targetModality:'text',details:'Ngữ cảnh',isPrivacyProtected:privateContent,piiMasked:privateContent});
  if(privateContent){expect(report.contentExcerpt).not.toContain('an@example.com');expect(report.contentExcerpt).not.toContain('0912345678');}
  else expect(report.contentExcerpt).toContain('an@example.com');
  expect(screen.getByText('Báo cáo đã được tiếp nhận!')).toBeTruthy();await act(async()=>vi.advanceTimersByTime(1500));expect(onClose).toHaveBeenCalledOnce();
});
test('image report modality controls valid reasons and resets the text reason',()=>{
  const submit=vi.fn();render(<ReportModal isOpen target={{...target,imageUrl:'/photo.png'}} onClose={vi.fn()} onSubmitReport={submit}/>);
  fireEvent.click(screen.getByRole('button',{name:'Chỉ hình ảnh'}));expect(document.querySelector('input[value="nsfw"]').checked).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Chỉ văn bản'}));expect(document.querySelector('input[value="toxic"]').checked).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Cả hai phần'}));fireEvent.click(screen.getAllByRole('radio').at(-1));
  fireEvent.submit(document.querySelector('form'));expect(submit.mock.calls[0][0]).toMatchObject({targetModality:'both',imageUrl:'/photo.png'});
});
test.each(['Toxic','Hate Speech','Violence','Normal'])('appeal sends a reason and original %s decision',async(label)=>{
  const submit=vi.fn().mockResolvedValue({}),close=vi.fn();
  render(<AppealModal isOpen contentItem={{id:'p1',content:'Original',imageUrl:'/photo.png',aiStatus:{label,confidence:0.9}}} currentUser={user} onClose={close} onSubmitAppeal={submit}/>);
  expect(screen.getByRole('button',{name:'Gửi Đơn Khiếu Nại'}).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:/AI hiểu sai/}));
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'  Giải thích ngữ cảnh  '}});fireEvent.submit(document.querySelector('form'));
  await waitFor(()=>expect(submit).toHaveBeenCalledOnce());
  expect(submit.mock.calls[0][0]).toMatchObject({contentId:'p1',contentType:'post',aiPredictedLabel:label,appealReason:'Giải thích ngữ cảnh',status:'pending'});
  expect(await screen.findByText('Đơn khiếu nại đã được gửi!')).toBeTruthy();
});
test('appeal errors remain visible and can be corrected and resubmitted',async()=>{
  const submit=vi.fn().mockRejectedValueOnce(new Error('Đã có đơn đang xử lý')).mockResolvedValueOnce({});
  render(<AppealModal isOpen contentItem={{targetId:'c1',targetType:'comment',parentPostId:'p1',originalText:'Original',ai_label:'Toxic'}} onClose={vi.fn()} onSubmitAppeal={submit}/>);
  fireEvent.submit(document.querySelector('form'));expect(submit).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'Context'}});fireEvent.submit(document.querySelector('form'));
  expect(await screen.findByText('Đã có đơn đang xử lý')).toBeTruthy();fireEvent.submit(document.querySelector('form'));
  expect(await screen.findByText('Đơn khiếu nại đã được gửi!')).toBeTruthy();
  expect(submit.mock.calls[0][0]).toMatchObject({contentType:'comment',contentId:'c1',parentPostId:'p1'});
});
test.each(['Normal','Toxic','Hate Speech','Violence'])('moderator confirms a new appeal label %s in two steps',(label)=>{
  const confirm=vi.fn();render(<AppealResolutionModal isOpen appeal={{id:'a1',aiPredictedLabel:'Violence',originalText:'Text',user:{name:'An'},imageUrl:'/photo'}} onClose={vi.fn()} onConfirmResolve={confirm}/>);
  const labelButton=screen.getAllByRole('button').find(button=>button.textContent.includes(label));expect(labelButton).toBeTruthy();fireEvent.click(labelButton);
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'  Đã xem xét  '}});fireEvent.submit(document.querySelector('form'));expect(confirm).not.toHaveBeenCalled();
  const confirmation=screen.getAllByRole('button').find(button=>button.textContent.includes('Xác nhận')||button.textContent.includes('xác nhận'));
  expect(confirmation).toBeTruthy();fireEvent.click(confirmation);
  expect(confirm).toHaveBeenCalledWith('a1',expect.objectContaining({status:'approved',newLabel:label,oldLabel:'Violence',adminNotes:'Đã xem xét'}));
});
test.each(['toxic','hate_speech','violence','nsfw'])('report review proposes the appropriate labels for %s',(reason)=>{
  const confirm=vi.fn();render(<ReportResolutionModal isOpen report={{id:'r1',...target,imageUrl:'/photo',textLabel:'Normal',imageLabel:'Clean',reason}} onClose={vi.fn()} onConfirmResolve={confirm}/>);
  const radios=screen.getAllByRole('radio');fireEvent.click(radios[1]);
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'  Reviewed  '}});fireEvent.submit(document.querySelector('form'));
  expect(confirm).toHaveBeenCalledWith('r1',expect.objectContaining({status:'resolved_violation',adminNotes:'Reviewed'}));
});
test('closed moderation dialogs render nothing',()=>{
  const {container}=render(<><AiModerationModal isOpen={false}/><ReportModal isOpen={false}/><AppealModal isOpen={false}/><AppealResolutionModal isOpen={false}/><ReportResolutionModal isOpen={false}/></>);
  expect(container.innerHTML).toBe('');
});
