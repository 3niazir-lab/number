'use client';

import React from 'react';
import { CheckCircle2, Circle, Loader2, AlertCircle } from 'lucide-react';
import { formatPersianNumber } from '@/lib/client-api';

export interface ProgressStageItem {
  id: string;
  label: string;
  status: 'pending' | 'active' | 'done' | 'error';
}

interface StageProgressBarProps {
  title: string;
  percent: number;
  statusText?: string;
  state: 'idle' | 'running' | 'completed' | 'error';
  stages: ProgressStageItem[];
}

export function StageProgressBar({
  title,
  percent,
  statusText,
  state,
  stages,
}: StageProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));

  const barColor =
    state === 'error'
      ? 'bg-red-600 dark:bg-red-500'
      : state === 'completed'
        ? 'bg-emerald-600 dark:bg-emerald-500'
        : 'bg-blue-700 dark:bg-blue-500';

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
          {state === 'running' && (
            <Loader2 className="w-4 h-4 text-blue-700 dark:text-blue-400 animate-spin shrink-0" />
          )}
          {state === 'completed' && (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          )}
          {state === 'error' && (
            <AlertCircle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
          )}
          <span>{title}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
          {statusText && <span>{statusText}</span>}
          {statusText && <span aria-hidden="true">·</span>}
          <strong className="text-slate-900 dark:text-slate-100 font-bold">
            {formatPersianNumber(clamped)}٪
          </strong>
        </div>
      </div>

      {/* Progress Bar Track */}
      <div
        role="progressbar"
        aria-label={title}
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        className="w-full h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden"
      >
        <div
          className={`h-full ${barColor} rounded-full transition-all duration-300`}
          style={{ width: `${clamped}%` }}
        />
      </div>

      {/* Step-by-step Stages */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
        {stages.map((stage) => (
          <div
            key={stage.id}
            className={`flex items-center gap-1.5 text-xs whitespace-nowrap ${
              stage.status === 'done'
                ? 'text-emerald-800 dark:text-emerald-300 font-medium'
                : stage.status === 'active'
                  ? 'text-blue-800 dark:text-blue-300 font-semibold'
                  : stage.status === 'error'
                    ? 'text-red-700 dark:text-red-300 font-medium'
                    : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {stage.status === 'done' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            ) : stage.status === 'active' ? (
              <Loader2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 animate-spin shrink-0" />
            ) : stage.status === 'error' ? (
              <AlertCircle className="w-3.5 h-3.5 text-red-700 dark:text-red-400 shrink-0" />
            ) : (
              <Circle className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
            )}
            <span>{stage.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
