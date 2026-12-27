import { useState } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, ChevronDown, Info } from 'lucide-react';
import type { MetricExplanation } from '../lib/glossary';
import type { AssetReaction } from '../types/terminal';

interface InfoDropdownProps {
  info: MetricExplanation;
  variant?: 'inline' | 'row' | 'icon';
  label?: string;
  className?: string;
  reactions?: AssetReaction[];
}

function splitBullets(text: string): string[] {
  return text
    .split(/\s*·\s*|\s*→\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function renderDirIcon(dir: 'up' | 'down' | 'mixed', size = 'w-3 h-3') {
  if (dir === 'up') return <ArrowUp className={`${size} text-emerald-500 shrink-0`} />;
  if (dir === 'down') return <ArrowDown className={`${size} text-rose-500 shrink-0`} />;
  return <ArrowLeftRight className={`${size} text-amber-500 shrink-0`} />;
}

export function InfoDropdown({
  info,
  variant = 'inline',
  label = '¿Qué significa?',
  className = '',
  reactions,
}: InfoDropdownProps) {
  const [open, setOpen] = useState(false);

  const upItems = splitBullets(info.up);
  const downItems = splitBullets(info.down);

  return (
    <div className={className}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center gap-1 transition-colors select-none ${
          variant === 'icon'
            ? 'p-1 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-[#1A2332]'
            : variant === 'row'
              ? 'text-[11px] text-slate-500 dark:text-[#8B98AB] hover:text-blue-600 dark:hover:text-blue-400'
              : 'text-[11px] font-medium text-slate-500 dark:text-[#8B98AB] hover:text-blue-600 dark:hover:text-blue-400'
        }`}
        aria-expanded={open}
        title={`Explicación: ${info.title}`}
      >
        <Info className="w-3 h-3 shrink-0" />
        {variant !== 'icon' && <span>{open ? 'Ocultar' : label}</span>}
        {variant !== 'icon' && (
          <ChevronDown
            className={`w-3 h-3 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          />
        )}
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-2 rounded-xl border border-slate-200 dark:border-[#243041] bg-slate-50/95 dark:bg-[#0C121B] p-3 text-[11px] leading-relaxed flex flex-col gap-2.5"
        >
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100 text-xs">
              {info.title}
            </div>
            <p className="text-slate-600 dark:text-[#9AA7B8] mt-0.5">{info.what}</p>
          </div>

          {reactions && reactions.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2 border-t border-slate-200/80 dark:border-[#1D2636]">
              {reactions.map((rx) => (
                <div
                  key={rx.asset}
                  className="rounded-lg bg-white dark:bg-[#111824] border border-slate-200/70 dark:border-[#1E2736] px-2.5 py-2 flex flex-col gap-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {rx.asset}
                    </span>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono">
                      <span
                        className={`inline-flex items-center gap-0.5 font-semibold ${
                          rx.direction === 'up'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : rx.direction === 'down'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {renderDirIcon(rx.direction)}
                        {rx.direction === 'up' ? 'Sube' : rx.direction === 'down' ? 'Baja' : 'Mixto'}
                      </span>
                    </div>
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-[#8B98AB] leading-snug">
                    {rx.whatHappens}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200/80 dark:border-[#1D2636]">
              <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/40 px-2.5 py-2 flex flex-col gap-1">
                <div className="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 text-[10.5px] uppercase tracking-wide">
                  <ArrowUp className="w-3 h-3" />
                  Si sube / sale fuerte
                </div>
                <div className="flex flex-col gap-0.5 text-slate-700 dark:text-slate-200">
                  {upItems.map((line, i) => (
                    <span key={i} className="leading-snug">
                      {line}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-lg bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-900/40 px-2.5 py-2 flex flex-col gap-1">
                <div className="flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-400 text-[10.5px] uppercase tracking-wide">
                  <ArrowDown className="w-3 h-3" />
                  Si baja / sale flojo
                </div>
                <div className="flex flex-col gap-0.5 text-slate-700 dark:text-slate-200">
                  {downItems.map((line, i) => (
                    <span key={i} className="leading-snug">
                      {line}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {!reactions?.length && (
            <div className="text-[10.5px] font-mono text-slate-500 dark:text-[#7D899B] flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-sans text-slate-400">Activos que mueve:</span>
              <span className="text-slate-700 dark:text-slate-300 font-medium">{info.assets}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
