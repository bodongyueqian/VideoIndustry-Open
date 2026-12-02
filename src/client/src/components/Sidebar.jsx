import { useNavigate } from 'react-router-dom';

// Icon components
function BackArrowIcon({ className = '' }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 20 20">
      <path d="M8.33333 5L3.33333 10L8.33333 15" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.25" />
      <path d="M15.8333 10H4.16667" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.25" />
    </svg>
  );
}

export default function Sidebar() {
  const navigate = useNavigate();

  return (
    <div className="w-[100px] bg-white flex flex-col items-center py-6 px-4 border-r border-gray-200">
      {/* 返回按钮 */}
      <button
        onClick={() => navigate('/')}
        className="w-full flex flex-col items-center justify-center gap-1 py-3 rounded-[8px] hover:bg-[#F5F5F5] transition-all duration-200 mb-8"
      >
        <BackArrowIcon className="w-5 h-5 text-black" />
        <span className="text-[11px] text-[#8A8F98]">返回</span>
      </button>

      {/* 底部状态区 */}
      <div className="flex-1 flex flex-col items-center justify-end gap-4 w-full">
        <div className="text-center">
          <p className="text-[11px] text-[#8A8F98]">本地模式</p>
        </div>
      </div>
    </div>
  );
}
