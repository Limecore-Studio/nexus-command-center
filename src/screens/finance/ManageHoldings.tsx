import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import AppHeader from '../../components/AppHeader';
import { RowActions } from '../../components/kit/Menu';
import { useConfirm } from '../../components/ConfirmDialog';
import { deleteWithUndo, useUndoStore } from '../../store/useUndoStore';
import '../../i18n/lazy/del'; // del.*
import { useFinanceStore } from '../../store/useFinanceStore';
import { isHoldingClosed } from '../../lib/positionStatus';
import type { PortfolioHolding } from '../../types/finance';
import Glyph from '../../components/Glyph';
import HoldingForm from './HoldingForm';

// Add flow asks for the FIRST purchase inline so a single tap creates both
// the holding and its initial lot. Editing an existing holding never touches
// lots — that's what the Purchases sub-screen is for. This split is important:
// editing the ticker shouldn't accidentally erase your purchase history.
export default function ManageHoldings() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const allHoldings = useFinanceStore((s) => s.holdings);
  const undoHidden = useUndoStore((s) => s.hidden);
  const holdings = allHoldings.filter((h) => !undoHidden.has(h.id));
  const confirm = useConfirm();
  const portfolioLots = useFinanceStore((s) => s.portfolioLots);
  const deleteHolding = useFinanceStore((s) => s.deleteHolding);
  const refreshPortfolio = useFinanceStore((s) => s.refreshPortfolio);

  const [editing, setEditing] = useState<PortfolioHolding | null>(null);
  const [adding, setAdding] = useState(false);
  const [showClosed, setShowClosed] = useState(false);

  const lotsByHolding = (id: string) => portfolioLots.filter((l) => l.holdingId === id);

  // Fully-sold positions (e.g. a stock you bought then entirely closed) move
  // into a collapsed "Closed" section so the live list stays focused on what
  // you still hold — but they remain reachable to view purchase history or
  // remove. Same definition as Portfolio + the dividend projection.
  const openH = holdings.filter((h) => !isHoldingClosed(h, portfolioLots));
  const closedH = holdings.filter((h) => isHoldingClosed(h, portfolioLots));

  const startAdd = () => {
    setEditing(null);
    setAdding(true);
  };

  const startEdit = (h: PortfolioHolding) => {
    setAdding(false);
    setEditing(h);
  };

  const cancel = () => {
    setEditing(null);
    setAdding(false);
  };

  // A holding takes its purchases with it, so that one asks (NCC#526); an
  // empty one goes at once, with Undo.
  const onDelete = async (h: PortfolioHolding) => {
    const name = h.ticker.toUpperCase();
    const run = async () => {
      await deleteHolding(h.id);
      await refreshPortfolio();
    };
    const count = lotsByHolding(h.id).length;
    if (!count) deleteWithUndo(h.id, name, run);
    else if (await confirm({ title: t('del.title', { name }), message: t('del.holdingBody', { count }), confirmLabel: t('common.delete') })) await run();
  };

  const renderHoldingRow = (h: PortfolioHolding, closed = false) => {
    const lotCount = lotsByHolding(h.id).length;
    return (
      <div
        key={h.id}
        className={`flex items-center gap-2 py-2 border-b border-border/40 last:border-0 ${closed ? 'opacity-60' : ''}`}
      >
        <span className="text-[0.5625rem] uppercase text-text-muted w-10 flex-shrink-0">
          {t(`fin.assetAbbr.${h.assetType}`)}
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-heading font-semibold truncate">
            {h.ticker.toUpperCase()}
            {closed && <span className="ms-1.5 text-[0.5rem] uppercase tracking-wider text-text-muted">{t('fin.mh.closed')}</span>}
          </div>
          <div className="text-[0.625rem] text-text-muted truncate">
            {h.name} · {h.quantity}
            {h.sectorOverride && <> · {h.sectorOverride}</>}
          </div>
        </div>
        <button
          onClick={() => navigate(`/finance/portfolio/lots/${h.id}`)}
          className="text-[0.625rem] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border border-border text-text-muted active:border-border active:text-text flex-shrink-0"
        >
          <Glyph name="lots" size={11} className="inline-block align-[-1px] me-1" />{lotCount}
        </button>
        <RowActions label={h.ticker.toUpperCase()} onEdit={() => startEdit(h)} onDelete={() => void onDelete(h)} />
      </div>
    );
  };

  return (
    <>
      <AppHeader
        title={t('fin.mh.title')}
        back="/finance/portfolio"
        backLabel={t('fin.ov.portfolio')}
        showAvatar={false}
        action={
          <button
            data-add
            onClick={startAdd}
            className="chip press-spring"
          >
            {t('fin.mh.new')}
          </button>
        }
      />
      <div className="space-y-3">
        {(adding || editing != null) && (
          <HoldingForm key={editing?.id ?? 'new'} initial={editing} onClose={cancel} />
        )}

        <div className="card">
          <div className="font-heading font-semibold text-sm mb-2">{t('fin.mh.holdings')}</div>
          {holdings.length === 0 && (
            <div className="text-xs text-text-muted text-center py-4">
              {t('fin.mh.empty')}
            </div>
          )}
          {holdings.length > 0 && openH.length === 0 && (
            <div className="text-xs text-text-muted text-center py-4">
              {t('fin.mh.noOpen')}
            </div>
          )}
          {openH.map((h) => renderHoldingRow(h))}
        </div>

        {closedH.length > 0 && (
          <div className="card">
            <button
              onClick={() => setShowClosed((s) => !s)}
              className="w-full flex items-center justify-between text-sm font-heading font-semibold"
            >
              <span className="text-text-muted">{t('fin.mh.closedPositions')}</span>
              <span className="text-[0.625rem] uppercase tracking-wider text-text-muted">
                {closedH.length} · {showClosed ? '▲' : '▼'}
              </span>
            </button>
            {showClosed && (
              <div className="mt-2">
                {closedH.map((h) => renderHoldingRow(h, true))}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
