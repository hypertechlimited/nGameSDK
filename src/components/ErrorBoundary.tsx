import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  compact?: boolean;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('AlpenCore UI boundary caught error:', error, info.componentStack);
  }

  private handleRecover = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.compact) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-[#0d1720] p-4 text-xs text-[#c6d8e7]">
          <div className="max-w-sm rounded-lg border border-[#f59d7a]/35 bg-[#1b242e] p-3 space-y-2">
            <div className="flex items-center gap-2 font-bold text-[#f59d7a]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{this.props.fallbackTitle ?? 'Panel encountered an error'}</span>
            </div>
            <p className="text-[11px] text-[#9eb6cb] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={this.handleRecover}
              className="px-2.5 py-1 rounded bg-[#e88d2a] text-[#111d27] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Retry Panel
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="w-full h-full flex items-center justify-center bg-[#0c1620] text-[#eef4f9] p-6">
        <div className="max-w-md w-full rounded-2xl border border-white/15 bg-[#111d27] p-6 space-y-4 shadow-2xl">
          <div className="flex items-center gap-3 text-[#f59d7a]">
            <AlertTriangle className="w-6 h-6 shrink-0" />
            <h1 className="font-display font-bold text-lg text-[#eef4f9]">
              {this.props.fallbackTitle ?? 'Workbench Recovery'}
            </h1>
          </div>
          <p className="text-xs text-[#c6d8e7] leading-relaxed">
            A component failed while rendering ({this.state.message}). Your engine state has not been lost.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={this.handleRecover}
              className="px-3.5 py-2 rounded-lg bg-[#e88d2a] hover:bg-[#f29f3f] text-[#111d27] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Recover View
            </button>
          </div>
        </div>
      </div>
    );
  }
}
