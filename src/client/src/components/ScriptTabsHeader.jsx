import React from 'react';

export default function ScriptTabsHeader({ tabs, activeTab, onTabChange }) {
  return (
    <div className="workspace-tabs" role="group" aria-label="工作区视图">
      <div className="flex gap-6 h-full">
        {tabs.map((tab) => {
          const isActive = activeTab === tab;
          return (
            <button
              key={tab}
              aria-pressed={isActive}
              onClick={() => onTabChange && onTabChange(tab)}
              className={`workspace-tab ${isActive ? 'is-active' : ''}`}
            >
              {tab}
            </button>
          );
        })}
      </div>
    </div>
  );
}
