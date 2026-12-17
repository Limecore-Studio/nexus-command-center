import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Capacitor } from '@capacitor/core';
import pkg from '../../../package.json';
import { enqueue } from '../../db/syncQueue';
import { generateId } from '../../utils/uuid';
import { useSessionStore } from '../../store/useSessionStore';
import Glyph from '../../components/Glyph';
import { Sheet } from '../../components/kit/Overlay';

// Settings > Help & feedback > Send feedback. Split out of Settings.tsx with
// its state (limecore#12); v1.24 (NCC#423) moves the inline composer into a
// sheet (a centred dialog on the wider tiers) opened from its row.
//
// Queued through the existing syncQueue rather than posted directly, so a
// report written with no signal survives to the next drain. enqueue() is
// fire-and-forget by design; a delivery problem surfaces in the sync banner
// like every other queued write.
const FEEDBACK_CATEGORIES = ['bug', 'idea', 'praise', 'other'] as const;
const FEEDBACK_MAX = 4000;

export default function FeedbackSheet({ onClose, onSent }: { onClose: () => void; onSent: (notice: string) => void }) {
  const { t } = useTranslation();
  const user = useSessionStore((s) => s.user);
  const [fbCategory, setFbCategory] = useState<string>('bug');
  const [fbRating, setFbRating] = useState(0);
  const [fbMessage, setFbMessage] = useState('');
  const [fbNotice, setFbNotice] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = fbMessage.trim();
    if (!body) return setFbNotice(t('settings.feedbackEmpty'));
    if (!user) return setFbNotice(t('settings.feedbackSignIn'));
    const id = generateId();
    void enqueue('feedback', id, 'insert', {
      id,
      category: fbCategory,
      rating: fbRating || null,
      message: body,
      appVersion: pkg.version,
      platform: Capacitor.getPlatform(),
    });
    onSent(t('settings.feedbackThanks'));
  };

  return (
    <Sheet
      as="form"
      title={t('settings.feedbackSend')}
      onClose={onClose}
      onSubmit={submit}
      actions={
        <button type="submit" className="kit-btn kit-btn--primary" disabled={!fbMessage.trim()}>
          {t('settings.feedbackSend')}
        </button>
      }
    >
      <div className="kit-chips" role="radiogroup" aria-label={t('settings.feedbackCategory')}>
        {FEEDBACK_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            className="kit-chip"
            onClick={() => setFbCategory(c)}
            aria-checked={fbCategory === c}
          >
            {t(`settings.fbCat.${c}`)}
          </button>
        ))}
      </div>

      <div className="flex gap-1" role="group" aria-label={t('settings.feedbackRating')}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            className={`kit-ic-btn ${n <= fbRating ? 'text-primary' : 'text-text-muted'}`}
            onClick={() => setFbRating(n === fbRating ? 0 : n)}
            aria-label={t('settings.feedbackRatingN', { n })}
            aria-pressed={n <= fbRating}
          >
            <Glyph name="star" size={18} filled={n <= fbRating} />
          </button>
        ))}
      </div>

      <div className="kit-field">
        <textarea
          className="kit-input kit-input--multi"
          rows={5}
          value={fbMessage}
          maxLength={FEEDBACK_MAX}
          onChange={(e) => {
            setFbMessage(e.target.value);
            if (fbNotice) setFbNotice(null);
          }}
          placeholder={t('settings.feedbackPlaceholder')}
          aria-label={t('settings.feedback')}
          aria-describedby="fb-meta"
        />
        <p id="fb-meta" className="kit-helper flex justify-between gap-3">
          <span>{t('settings.feedbackMeta', { app: 'Nexus Command Center', version: pkg.version })}</span>
          <span className="set-mono">
            {fbMessage.length}/{FEEDBACK_MAX}
          </span>
        </p>
      </div>
      {fbNotice && (
        <p className="kit-helper" role="status">
          {fbNotice}
        </p>
      )}
    </Sheet>
  );
}
