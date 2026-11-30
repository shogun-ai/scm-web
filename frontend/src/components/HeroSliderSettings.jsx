import { useId } from 'react';
import {
  DEFAULT_HERO_SLIDER_INTERVAL,
  MIN_HERO_SLIDER_INTERVAL,
  MAX_HERO_SLIDER_INTERVAL,
  isValidHeroSliderInterval,
} from '../../../shared/heroSliderConfig.js';

export default function HeroSliderSettings({ value, onChange }) {
  const inputId = useId();
  const isDisabled = value === 0;
  const isValid = isValidHeroSliderInterval(value);

  return (
    <div className="space-y-4 rounded-2xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.08] md:p-4">
      <div>
        <h5 className="text-sm font-semibold text-white">Нүүрний слайд солигдох хугацаа</h5>
        <p className="mt-1 text-xs leading-relaxed text-[var(--adm-ink-3)]">Нүүр хуудасны бүх слайд, сэрэмжлүүлэг энэ хугацаагаар автоматаар солигдоно.</p>
      </div>
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-[var(--adm-ink-2)]">
        <input
          type="checkbox"
          checked={!isDisabled}
          onChange={event => onChange(event.target.checked ? DEFAULT_HERO_SLIDER_INTERVAL : 0)}
          className="h-[18px] w-[18px] shrink-0 cursor-pointer accent-[var(--hue)]"
        />
        Автоматаар солих
      </label>
      {!isDisabled && (
        <div className="space-y-2">
          <label htmlFor={inputId} className="adm-label block">Хугацаа (секунд)</label>
          <input
            id={inputId}
            type="number"
            min={MIN_HERO_SLIDER_INTERVAL}
            max={MAX_HERO_SLIDER_INTERVAL}
            step="1"
            value={Number.isFinite(value) ? value : ''}
            onChange={event => onChange(event.target.value === '' ? '' : event.target.valueAsNumber)}
            aria-invalid={!isValid}
            aria-describedby={`${inputId}-hint`}
            className="adm-field adm-tnum w-32"
          />
          <div className="flex flex-wrap gap-2">
            {[5, 15, 30, 60].map(seconds => (
              <button
                key={seconds}
                type="button"
                onClick={() => onChange(seconds)}
                aria-pressed={value === seconds}
                className={`adm-row-btn ${value === seconds ? '!border-[var(--hue)] !bg-white/[0.14] !text-white' : ''}`}
              >
                {seconds} сек
              </button>
            ))}
          </div>
          <p id={`${inputId}-hint`} className={`text-xs ${isValid ? 'text-[var(--adm-ink-3)]' : 'text-[#FFC9D3]'}`}>
            {MIN_HERO_SLIDER_INTERVAL}–{MAX_HERO_SLIDER_INTERVAL} секундийн бүхэл тоо оруулна уу. Жишээ: 15.
          </p>
        </div>
      )}
      {isDisabled && <p className="text-xs text-[var(--adm-ink-3)]">Автомат солилт унтарсан. Зочин баруун, зүүн сумыг дарж слайд солино.</p>}
    </div>
  );
}
