import React from 'react';

interface SillageLogoProps {
  className?: string;
}

export const SillageLogo: React.FC<SillageLogoProps> = ({className = ''}) => {
  return (
    <div className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="9" width="3" height="6" rx="1.5" className="fill-[#7C3AED] dark:fill-[#C4B5FD]" />
        <rect x="7.5" y="4" width="3" height="16" rx="1.5" className="fill-[#6D38C5] dark:fill-[#A78BFA]" />
        <rect x="13" y="6.5" width="3" height="11" rx="1.5" className="fill-[#8B5CF6] dark:fill-[#C4B5FD]" />
        <rect x="18.5" y="8.5" width="3" height="7" rx="1.5" className="fill-[#6D38C5] dark:fill-[#7C3AED]" />
      </svg>
      <span className="font-display text-xl font-bold tracking-tight text-[#161224] dark:text-[#F8F7FC]">
        DNL
      </span>
    </div>
  );
};
