import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getAssetMeta } from '../lib/assetMeta';

interface AssetHoverTipProps {
  symbol: string;
  fallbackLabel?: string;
  /** Optional extra live metrics shown inside the tooltip */
  extraLines?: Array<{ label: string; value: string; tone?: 'pos' | 'neg' | 'neutral' }>;
  children: ReactNode;
  className?: string;
  as?: 'span' | 'div';
}

export function AssetHoverTip({
  symbol,
  fallbackLabel,
  extraLines,
  children,
  className = '',
  as = 'span',
}: AssetHoverTipProps) {
  const triggerRef = useRef<HTMLElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; placement: 'above' | 'below' } | null>(null);

  const meta = getAssetMeta(symbol, fallbackLabel);

  const updatePos = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cardW = 276;
    const estimatedH = 148 + (extraLines?.length ?? 0) * 18;
    const margin = 10;

    let left = rect.left + rect.width / 2 - cardW / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - cardW - margin));

    const spaceAbove = rect.top;
    const placement: 'above' | 'below' =
      spaceAbove >= estimatedH + 14 || spaceAbove > window.innerHeight - rect.bottom
        ? 'above'
        : 'below';

    const top = placement === 'above' ? rect.top - 8 : rect.bottom + 8;
    setPos({ left, top, placement });
  };

  useEffect(() => {
    if (!pos) return;
    const hide = () => setPos(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [pos]);

  const roleColor =
    meta.role === 'Defensivo' || meta.role === 'Cobertura'
      ? 'text-emerald-400'
      : meta.role === 'Cíclico'
        ? 'text-sky-400'
        : meta.role === 'Mega-Cap'
          ? 'text-amber-400'
          : 'text-slate-300';

  const tip =
    pos &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        role="tooltip"
        style={{
          position: 'fixed',
          left: pos.left,
          top: pos.top,
          width: 276,
          transform: pos.placement === 'above' ? 'translateY(-100%)' : 'none',
          pointerEvents: 'none',
          zIndex: 9999,
        }}
        className="rounded-xl bg-[#0E141E]/98 text-slate-100 border border-[#2A364B] shadow-2xl p-3 text-[11.5px] leading-snug"
      >
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: meta.color }}
              />
              <span className="font-mono font-bold text-sm text-white tracking-tight">
                {meta.symbol}
              </span>
              <span className="text-[10.5px] text-slate-400 truncate">
                · {meta.category}
              </span>
            </div>
            <div className="text-[11px] font-medium text-slate-200 mt-0.5 truncate">
              {meta.name}
            </div>
          </div>
          <span className={`text-[10px] font-medium whitespace-nowrap shrink-0 ${roleColor}`}>
            {meta.role}
          </span>
        </div>

        <p className="text-[11px] text-slate-300 leading-relaxed">
          {meta.shortDesc}
        </p>

        <div className="mt-2 pt-1.5 border-t border-[#1F293A] text-[10.5px] text-slate-400">
          <span className="font-semibold text-slate-300">Lo mueve:</span> {meta.drivers}
        </div>

        {extraLines && extraLines.length > 0 && (
          <div className="mt-1.5 pt-1.5 border-t border-[#1F293A] flex flex-col gap-0.5 font-mono tabular-nums text-[10.5px]">
            {extraLines.map((line) => (
              <div key={line.label} className="flex items-center justify-between gap-2">
                <span className="font-sans text-slate-400">{line.label}</span>
                <span
                  className={
                    line.tone === 'pos'
                      ? 'text-emerald-400 font-semibold'
                      : line.tone === 'neg'
                        ? 'text-rose-400 font-semibold'
                        : 'text-slate-100'
                  }
                >
                  {line.value}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>,
      document.body
    );

  const Tag = as;

  return (
    <Tag
      ref={triggerRef as never}
      onMouseEnter={updatePos}
      onMouseMove={() => {
        if (!pos) updatePos();
      }}
      onMouseLeave={() => setPos(null)}
      onFocus={updatePos}
      onBlur={() => setPos(null)}
      className={className}
    >
      {children}
      {tip}
    </Tag>
  );
}
