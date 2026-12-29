// v2.1: the period switcher at the top of Weekly Review and Year in Review:
// arrows on both sides of the dates, like the kit calendar's month row.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import './kit/kit.css';

interface PeriodStepperProps {
  label: string;
  period: string;
  prevLabel: string;
  nextLabel: string;
  onPrev: () => void;
  onNext: () => void;
  nextDisabled: boolean;
}

export default function PeriodStepper({ label, period, prevLabel, nextLabel, onPrev, onNext, nextDisabled }: PeriodStepperProps) {
  return (
    <div className="card period-stepper">
      <button type="button" className="kit-ic-btn" onClick={onPrev} aria-label={prevLabel}>
        <ChevronLeft size={20} className="rtl-mirror" aria-hidden="true" />
      </button>
      <div className="min-w-0 text-center">
        <div className="text-[0.5625rem] uppercase tracking-[0.2em] text-text-muted">{label}</div>
        <div className="font-heading font-semibold text-sm" aria-live="polite">{period}</div>
      </div>
      <button type="button" className="kit-ic-btn" onClick={onNext} disabled={nextDisabled} aria-label={nextLabel}>
        <ChevronRight size={20} className="rtl-mirror" aria-hidden="true" />
      </button>
    </div>
  );
}
