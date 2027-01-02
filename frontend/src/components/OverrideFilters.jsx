import { useMemo } from 'react';
import { overrideSourceName, overrideTypeName } from '../utils/overrideFilters';

export default function OverrideFilters({ logs, value, onChange, placeholder }) {
  const labels = useMemo(() => {
    const names = new Map();
    for (const log of logs) {
      for (const label of [log.originalAiLabel || log.oldLabel, log.correctedLabel || log.newLabel]) {
        const name = String(label || '').trim();
        if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
      }
    }
    return [...names].sort((a, b) => a[1].localeCompare(b[1]));
  }, [logs]);
  const controls = [
    ['before', 'Nhãn AI ban đầu', labels],
    ['after', 'Nhãn đã duyệt', labels],
    ['source', 'Nguồn', ['Báo cáo', 'Khiếu nại', 'Thủ công', 'Chưa rõ'].map(name => [name, name])],
    ['type', 'Loại nội dung', [...new Set(logs.map(overrideTypeName))].map(name => [name, name])],
    ['change', 'Kết quả', [['changed', 'Đã đổi nhãn'], ['same', 'Giữ nguyên nhãn']]],
  ];
  const field = 'mt-1 h-9 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
  return (
    <div className="grid w-full grid-cols-2 gap-3 text-xs font-semibold text-slate-600 sm:grid-cols-3 xl:grid-cols-5 dark:text-slate-300">
      <label className="col-span-full xl:col-span-4">Tìm kiếm
        <input type="search" className={field} placeholder={placeholder} value={value.search || ''}
          onChange={event => onChange({ ...value, search: event.target.value })} />
      </label>
      {controls.map(([key, name, options]) => (
        <label key={key} className="min-w-0">{name}
          <select className={field} value={value[key] || ''} onChange={event => onChange({ ...value, [key]: event.target.value })}>
            <option value="">Tất cả</option>
            {options.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select>
        </label>
      ))}
      <button type="button" onClick={() => onChange({})} className="self-end h-9 rounded-lg text-blue-700 hover:bg-blue-50 dark:text-blue-300 xl:col-start-5 xl:row-start-1">Xóa bộ lọc</button>
    </div>
  );
}
