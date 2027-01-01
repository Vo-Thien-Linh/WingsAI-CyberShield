// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/services/authService',()=>({authService:{checkHealth:vi.fn(),getSavedAccounts:vi.fn(),removeSavedAccount:vi.fn(),login:vi.fn(),register:vi.fn(),verifyEmail:vi.fn(),resendVerificationOtp:vi.fn(),forgotPassword:vi.fn(),verifyResetOtp:vi.fn(),resetPassword:vi.fn()}}));
import {authService as auth} from '../../src/services/authService';
import AuthModal from '../../src/components/AuthModal';
const flush=async()=>act(async()=>{await Promise.resolve();});
const submit=async()=>{await act(async()=>fireEvent.submit(document.querySelector('form')));};
const change=(placeholder,value)=>fireEvent.change(screen.getByPlaceholderText(placeholder),{target:{value}});
beforeEach(()=>{
  vi.useFakeTimers();for(const fn of Object.values(auth))fn.mockReset();
  auth.checkHealth.mockResolvedValue(true);auth.getSavedAccounts.mockReturnValue([]);
  auth.login.mockResolvedValue({user:{id:'u1',name:'An'}});
  for(const name of ['register','verifyEmail','resendVerificationOtp','forgotPassword','verifyResetOtp','resetPassword'])auth[name].mockResolvedValue({success:true,data:{email_sent:true,masked_email:'a***@example.com'}});
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();});
test('login submits typed credentials, toggles password visibility and completes navigation',async()=>{
  const success=vi.fn(),close=vi.fn();render(<AuthModal isOpen onClose={close} onAuthSuccess={success} noticeMessage="Vui lòng đăng nhập để tiếp tục"/>);await flush();
  change('Nhập email (ten@gmail.com) hoặc SĐT (09...)','an@example.com');change('Nhập mật khẩu của bạn','Password123');
  const password=screen.getByPlaceholderText('Nhập mật khẩu của bạn');const toggle=password.parentElement.querySelector('button');fireEvent.click(toggle);expect(password.type).toBe('text');fireEvent.click(toggle);expect(password.type).toBe('password');
  await submit();expect(auth.login).toHaveBeenCalledWith('an@example.com','Password123');expect(screen.getByText(/Đăng nhập thành công/)).toBeTruthy();
  await act(async()=>vi.advanceTimersByTimeAsync(700));expect(success).toHaveBeenCalledWith({id:'u1',name:'An'});expect(close).toHaveBeenCalledOnce();
});
test('login errors remain on screen and saved accounts can be selected and removed',async()=>{
  auth.getSavedAccounts.mockReturnValue([{identifier:'saved@example.com',name:'Saved User',email:'saved@example.com',avatar:'/avatar'}]);auth.removeSavedAccount.mockReturnValue([]);auth.login.mockRejectedValue(new Error('Sai mật khẩu'));
  render(<AuthModal isOpen onClose={vi.fn()} onAuthSuccess={vi.fn()}/>);await flush();
  fireEvent.focus(screen.getByPlaceholderText('Nhập email (ten@gmail.com) hoặc SĐT (09...)'));fireEvent.click(screen.getByText('Saved User'));expect(screen.getByPlaceholderText('Nhập email (ten@gmail.com) hoặc SĐT (09...)').value).toBe('saved@example.com');
  fireEvent.click(screen.getByTitle('Gợi ý tài khoản đã từng đăng nhập'));fireEvent.click(screen.getByTitle('Xóa khỏi danh sách gợi ý'));expect(auth.removeSavedAccount).toHaveBeenCalledWith('saved@example.com');
  change('Nhập mật khẩu của bạn','Wrong123');await submit();expect(screen.getByText('Sai mật khẩu')).toBeTruthy();fireEvent.mouseDown(document.body);
});
test('backend health failures are retried and stop polling after recovery',async()=>{
  auth.checkHealth.mockResolvedValueOnce(false).mockResolvedValue(true);const {unmount}=render(<AuthModal isOpen onClose={vi.fn()}/>);await flush();expect(auth.checkHealth).toHaveBeenCalledTimes(1);
  await act(async()=>vi.advanceTimersByTimeAsync(2500));expect(auth.checkHealth).toHaveBeenCalledTimes(2);unmount();expect(vi.getTimerCount()).toBe(0);
});
const fillRegistration=()=>{
  change('Ví dụ: Nguyễn Văn An (từ 3 - 30 ký tự)','Nguyễn An');change('ten@gmail.com (sẽ nhận mã xác thực)','an@example.com');change('Ví dụ: 0912345678','0912345678');change('Tối thiểu 8 ký tự, có hoa, thường, số','Password123');change('Nhập lại mật khẩu','Password123');fireEvent.click(document.querySelector('#accept-wings-terms'));
};
test('registration requires consent and terms can be read before accepting',async()=>{
  render(<AuthModal isOpen initialTab="register" onClose={vi.fn()}/>);await flush();
  const consent=document.querySelector('#accept-wings-terms');
  const submitButton=screen.getByRole('button',{name:/Đăng ký & Nhận mã/});
  expect(consent.checked).toBe(false);expect(submitButton.disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'điều khoản sử dụng WINGS'}));
  expect(screen.getByRole('dialog',{name:'Điều khoản sử dụng WINGS'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Đóng điều khoản'}));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(consent);expect(submitButton.disabled).toBe(false);
  fireEvent.click(consent);expect(submitButton.disabled).toBe(true);
});
test('registration proceeds to OTP verification, resend and successful login return',async()=>{
  render(<AuthModal isOpen initialTab="register" onClose={vi.fn()}/>);await flush();fillRegistration();await submit();expect(auth.register).toHaveBeenCalledWith({fullName:'Nguyễn An',email:'an@example.com',phone:'0912345678',password:'Password123',confirmPassword:'Password123',termsAccepted:true});
  const otp=screen.getByPlaceholderText('• • • • • •');fireEvent.change(otp,{target:{value:'123456'}});
  auth.verifyEmail.mockRejectedValueOnce(new Error('OTP hết hạn'));await submit();expect(screen.getByText('OTP hết hạn')).toBeTruthy();
  await act(async()=>vi.advanceTimersByTimeAsync(60000));const resend=screen.getAllByRole('button').find(b=>/Gửi lại/.test(b.textContent));expect(resend).toBeTruthy();await act(async()=>fireEvent.click(resend));expect(auth.resendVerificationOtp).toHaveBeenCalledWith('an@example.com');
  auth.verifyEmail.mockResolvedValueOnce({success:true});await submit();await act(async()=>vi.advanceTimersByTimeAsync(1500));expect(screen.getByPlaceholderText('Nhập mật khẩu của bạn')).toBeTruthy();
});
test('registration server errors do not advance to verification',async()=>{
  auth.register.mockRejectedValue(new Error('Email đã tồn tại'));render(<AuthModal isOpen initialTab="register" onClose={vi.fn()}/>);await flush();fillRegistration();await submit();expect(screen.getByText('Email đã tồn tại')).toBeTruthy();expect(screen.queryByPlaceholderText('• • • • • •')).toBeNull();
});
const startRecovery=async()=>{
  render(<AuthModal isOpen initialTab="forgot-password" onClose={vi.fn()}/>);await flush();change('ten@gmail.com hoặc 09...','an@example.com');await submit();
};
test('password recovery requests OTP, verifies it and submits a new password',async()=>{
  await startRecovery();expect(auth.forgotPassword).toHaveBeenCalledWith('an@example.com');change('------','123456');await submit();expect(auth.verifyResetOtp).toHaveBeenCalledWith('an@example.com','123456');
  change('Tối thiểu 8 ký tự, có hoa, thường, số','NewPassword123');change('Nhập lại mật khẩu mới','NewPassword123');await submit();expect(auth.resetPassword).toHaveBeenCalledWith('an@example.com','123456','NewPassword123','NewPassword123');
  await act(async()=>vi.advanceTimersByTimeAsync(1500));expect(screen.getByPlaceholderText('Nhập mật khẩu của bạn')).toBeTruthy();
});
test.each([['short','short','8 kí tự'],['abcdefgh','abcdefgh','hoa, thường'],['Password123','Different123','không khớp']])('password reset rejects %s before sending credentials',async(password,confirm,message)=>{
  await startRecovery();change('------','123456');await submit();change('Tối thiểu 8 ký tự, có hoa, thường, số',password);change('Nhập lại mật khẩu mới',confirm);await submit();expect(screen.getByText(new RegExp(message))).toBeTruthy();expect(auth.resetPassword).not.toHaveBeenCalled();
});
test('recovery handles invalid OTP and service failures without losing the current step',async()=>{
  auth.forgotPassword.mockRejectedValueOnce(new Error('Không tìm thấy tài khoản'));await startRecovery();expect(screen.getByText('Không tìm thấy tài khoản')).toBeTruthy();await submit();change('------','12');await submit();expect(auth.verifyResetOtp).not.toHaveBeenCalled();
  change('------','123456');auth.verifyResetOtp.mockRejectedValueOnce(new Error('Mã sai'));await submit();expect(screen.getByText('Mã sai')).toBeTruthy();
  await submit();change('Tối thiểu 8 ký tự, có hoa, thường, số','Password123');change('Nhập lại mật khẩu mới','Password123');auth.resetPassword.mockRejectedValueOnce(new Error('Lỗi lưu mật khẩu'));await submit();expect(screen.getByText('Lỗi lưu mật khẩu')).toBeTruthy();
});
test('closed authentication dialog does not call health or render forms',()=>{
  const {container}=render(<AuthModal isOpen={false}/>);expect(container.innerHTML).toBe('');expect(auth.checkHealth).not.toHaveBeenCalled();
});
