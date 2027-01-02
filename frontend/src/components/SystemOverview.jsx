import { useEffect, useState } from 'react';
import { ArrowRight, RefreshCw, Users, Flag, Scale, CheckCircle, PencilLine } from 'lucide-react';
import { fetchAdminStats } from '../api/client';

const panel = 'rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900';
const muted = 'text-xs text-slate-500 dark:text-slate-400';
const number = value => value.toLocaleString('vi-VN');

function IntakeChart({ rows, en }) {
  const [hover, setHover] = useState(null);
  const peak = Math.max(...rows.map(row => row.reports + row.appeals));
  const step = Math.max(1, Math.ceil(peak / 4));
  const totals = rows.reduce((sum, row) => [sum[0] + row.reports, sum[1] + row.appeals], [0, 0]);
  const describe = row => row.day + ' · ' + row.reports + (en ? ' reports · ' : ' báo cáo · ') + row.appeals + (en ? ' appeals' : ' khiếu nại');
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium">
        {[en ? 'Reports' : 'Báo cáo', en ? 'Appeals' : 'Khiếu nại'].map((label, i) => (
          <span key={label} className="flex items-center gap-2">
            <span className={i ? 'size-2.5 rounded-sm bg-teal-500' : 'size-2.5 rounded-sm bg-blue-600'} />
            {label} <strong>{number(totals[i])}</strong>
          </span>
        ))}
      </div>
      {!peak ? <p className="py-20 text-center text-sm">{en ? 'No requests during this period.' : 'Chưa nhận báo cáo hoặc khiếu nại trong khoảng này.'}</p> : <>
        <div className="relative mt-7 ml-10 h-44">
          {[0,1,2,3,4].map(i => (
            <div key={i} style={{ bottom: i * 25 + '%' }} className="absolute inset-x-0 border-t border-slate-200 dark:border-slate-700">
              <span className="absolute right-full mr-2 -translate-y-1/2 text-[11px] text-slate-500">{number(i * step)}</span>
            </div>
          ))}
          <div className="absolute inset-0 flex">
            {rows.map((row, i) => (
              <button type="button" key={row.day} aria-label={describe(row)}
                onPointerEnter={() => setHover(row)} onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(row)} onBlur={() => setHover(null)} onClick={() => setHover(row)}
                className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end hover:bg-blue-500/5">
                <span className="w-2/3 max-w-9 rounded-t-sm bg-teal-500" style={{height: row.appeals * 25 / step + '%'}} />
                <span className="w-2/3 max-w-9 bg-blue-600" style={{height: row.reports * 25 / step + '%'}} />
                {(i === 0 || i === rows.length - 1 || (rows.length === 12 ? true : rows.length === 7 ? i % 2 === 0 : i % 7 === 0 && i < 28)) &&
                  <span className="absolute top-full mt-2 whitespace-nowrap text-[10px] text-slate-500">{row.day}</span>}
              </button>
            ))}
          </div>
        </div>
        <p className={muted + ' mt-9 text-center'}>{describe(hover || rows.at(-1))}</p>
      </>}
    </div>
  );
}

export default function SystemOverview({ userId, isEn: en, onOpen }) {
  const [stats, setStats] = useState(null);
  const [days, setDays] = useState(7);
  const [year, setYear] = useState(null);
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState('loading');
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setStatus('loading');
      try {
        const { data } = await fetchAdminStats(userId, controller.signal);
        if (!data?.accounts || !data.distribution || !data.trend?.length) throw new Error('Missing statistics');
        if (!controller.signal.aborted) {
          setStats(data);
          setStatus('ready');
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          if (error.status === 401 || error.status === 403) setStats(null);
          setStatus(error.message === 'Missing statistics' ? 'outdated' : 'error');
        }
      }
    }
    load();
    const timer = setInterval(load, 60000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [userId, retry]);

  const years = [...new Set(stats?.yearly?.map(row => row.year))].reverse();
  const selectedYear = years.includes(year) ? year : years[0];
  const annual = days === 'year';
  const monthlyRows = stats?.yearly?.filter(row => row.year === selectedYear)
    .map(row => ({ ...row, day: (en ? 'M' : 'T') + row.month }));
  const labels = stats && [
    ['Normal', stats.distribution.normal, '#2563eb'],
    ['Toxic', stats.distribution.toxic, '#e6a124'],
    ['Hate Speech', stats.distribution.hateSpeech, '#0d9488'],
    ['Violence', stats.distribution.violence, '#e45660'],
  ];
  const total = labels?.reduce((sum, [, count]) => sum + count, 0);
  let offset = 0;
  const segments = total && labels.map(([, count, color]) => {
    const start = offset;
    offset += count / total * 100;
    return color + ' ' + start + '% ' + offset + '%';
  });
  return (
    <section className="mt-5 space-y-4 text-slate-900 dark:text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{en ? 'Reports & Content Moderation' : 'Báo cáo & Kiểm duyệt nội dung'}</h2>
          <p role="status" className={muted + ' mt-1'}>
            {status === 'outdated' ? (en ? 'Restart the moderation service to load the dashboard update.' : 'API thiếu dữ liệu biểu đồ. Hãy khởi động lại dịch vụ kiểm duyệt rồi bấm Làm mới.') :
              status === 'error' ? (en ? 'Update failed. Check the statistics service.' : 'Cập nhật thất bại. Hãy kiểm tra dịch vụ thống kê.') :
              status === 'loading' ? (en ? 'Updating…' : 'Đang cập nhật…') : (en ? 'Updated ' : 'Cập nhật lúc ') +
              new Date(stats.updatedAt).toLocaleTimeString(en ? 'en-GB' : 'vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' · GMT+7'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          <button type="button" disabled={status === 'loading'} onClick={() => setRetry(n => n + 1)} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
            <RefreshCw size={15} className={status === 'loading' ? 'animate-spin' : ''} />{en ? 'Refresh' : 'Làm mới'}
          </button>
          {onOpen && <button type="button" onClick={onOpen} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-white hover:bg-blue-700">
            {en ? 'Open moderation page' : 'Mở trang kiểm duyệt'} <ArrowRight size={15} />
          </button>}
        </div>
      </div>
      {stats && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            [Flag, en ? 'Pending reports' : 'Báo cáo chờ xử lý', stats.pendingReports],
            [Scale, en ? 'Pending appeals' : 'Khiếu nại chờ xử lý', stats.pendingAppeals],
            [CheckCircle, en ? 'Confirmed reports' : 'Báo cáo xác nhận vi phạm', stats.confirmedReports],
            [PencilLine, en ? 'Label reviews' : 'Lượt hiệu chỉnh nhãn', stats.overrideCount],
          ].map(([Icon, name, count]) => (
            <div key={name} className={panel}>
              <div className="flex items-center justify-between gap-2 text-sm font-medium text-slate-600 dark:text-slate-300">{name}<Icon size={18} className="shrink-0 text-blue-600 dark:text-blue-400" /></div>
              <p className="mt-2 text-3xl font-bold tabular-nums">{number(count)}</p>
            </div>
          ))}
        </div>
        <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
          <div className={panel}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{annual ? (en ? 'Monthly requests' : 'Yêu cầu tiếp nhận theo tháng') : (en ? 'Incoming requests' : 'Yêu cầu tiếp nhận theo ngày')}</h3>
              <div className="flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {annual && years.length > 0 && <select aria-label={en ? 'Year' : 'Năm thống kê'} value={selectedYear}
                  onChange={event => setYear(Number(event.target.value))} className="mr-1 rounded-md bg-white px-2 text-xs font-semibold dark:bg-slate-800">
                  {years.map(y => <option key={y} value={y}>{y}</option>)}
                </select>}
                {[7,30,'year'].map(n => <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}
                  className={'rounded-md px-3 py-1.5 text-xs font-semibold ' + (days === n ? 'bg-white text-blue-700 shadow-sm dark:text-blue-300' : 'text-slate-500')}>
                  {n === 'year' ? (en ? 'Year' : 'Theo năm') : n + (en ? ' days' : ' ngày')}
                </button>)}
              </div>
            </div>
            <p className={muted + ' mb-4'}>{en ? 'Group reports are counted when escalated to the platform.' : 'Báo cáo nhóm được tính từ ngày chuyển lên Admin tổng.'}</p>
            {annual && !monthlyRows?.length
              ? <p role="alert">{en ? 'Restart the moderation service for annual data.' : 'Cần khởi động lại dịch vụ kiểm duyệt để tải số liệu năm.'}</p>
              : <IntakeChart key={annual ? selectedYear : days} rows={annual ? monthlyRows : stats.trend.slice(-days)} en={en} />}
          </div>
          <div className={panel}>
            <h3 className="font-bold">{en ? 'Current label distribution' : 'Phân bố nhãn hiện tại'}</h3>
            <p className={muted + ' mt-1'}>{en ? 'Published posts and comments with the four labels' : 'Bài viết đã đăng và bình luận có một trong bốn nhãn'}</p>
            <div className="my-7 flex flex-wrap items-center justify-center gap-6">
              <div aria-hidden="true" className="grid size-40 place-items-center rounded-full" style={{background: total ? 'conic-gradient(' + segments.join(',') + ')' : 'var(--color-slate-200)'}}>
                <div className="grid size-28 place-content-center rounded-full bg-white text-center dark:bg-slate-900">
                  <strong className="text-xl">{number(total)}</strong><span className={muted}>{en ? 'items' : 'nội dung'}</span>
                </div>
              </div>
              <dl className="min-w-44 flex-1 space-y-4 text-sm">
                {labels.map(([name, count, color]) => <div key={name} className="flex justify-between gap-3">
                  <dt className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{backgroundColor: color}} />{name}</dt>
                  <dd className="font-semibold tabular-nums">{number(count)} <span className={muted}>{total ? (100 * count / total).toFixed(1) + '%' : '—'}</span></dd>
                </div>)}
              </dl>
            </div>
          </div>
        </div>
        <div className={panel + ' flex flex-wrap items-center gap-x-8 gap-y-4 text-sm'}>
          <h3 className="flex items-center gap-2 font-bold"><Users size={18} />{en ? 'Total accounts' : 'Tổng số tài khoản'} · {number(stats.accounts.total)}</h3>
          <span>Admin <b>{number(stats.accounts.admins)}</b></span>
          <span>Moderator <b>{number(stats.accounts.moderators)}</b></span>
          <span>{en ? 'Members' : 'Thành viên'} <b>{number(stats.accounts.total - stats.accounts.admins - stats.accounts.moderators)}</b></span>
        </div>
      </>}
    </section>
  );
}
