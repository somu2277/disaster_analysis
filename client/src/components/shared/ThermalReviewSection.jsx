import React, { useEffect, useState } from 'react';
import { Check, Edit3, RotateCcw, Save, Trash2, Loader2 } from 'lucide-react';
import InteractiveImageViewer from './InteractiveImageViewer';
import StatusBadge from '../ui/StatusBadge';
import { saveThermalReview } from '../../services/thermalApi';
import { formatBoxConfidence, getTemperatureDisplay } from '../../utils/thermalDisplay';
import { extractApiErrorMessage } from '../../services/apiClient';

/**
 * Annotated thermal image viewer + Human Review Mode editor + numbered box table.
 * Preserves automated AI counts while storing human-verified corrections alongside them.
 */
const ThermalReviewSection = ({ record, imageSrc, onRecordUpdated }) => {
  const initialBoxes = record?.humanReview?.reviewed
    ? record.humanReview.boxes || []
    : record?.peopleSummary?.boxes || [];

  const [reviewMode, setReviewMode] = useState(false);
  const [draftBoxes, setDraftBoxes] = useState(initialBoxes);
  const [notes, setNotes] = useState(record?.humanReview?.notes || '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  useEffect(() => {
    const nextBoxes = record?.humanReview?.reviewed
      ? record.humanReview.boxes || []
      : record?.peopleSummary?.boxes || [];
    setDraftBoxes(nextBoxes);
    setNotes(record?.humanReview?.notes || '');
    setReviewMode(false);
    setSaveError(null);
  }, [record]);

  if (!record) return null;

  const isTrainedDetector = record.detectorMode === 'trained_detector';
  const tempDisplay = getTemperatureDisplay(record);
  const activeBoxes = reviewMode ? draftBoxes : initialBoxes;

  const confirmedCount = activeBoxes.filter((b) => b.tier === 'confirmed' || b.tier === 'manual').length;
  const possibleCount = activeBoxes.filter((b) => b.tier === 'possible').length;

  const handleAddBox = (newBox) => {
    setDraftBoxes((prev) => [...prev, newBox]);
  };

  const handleConfirmBox = (index) => {
    setDraftBoxes((prev) =>
      prev.map((box, i) => (i === index ? { ...box, tier: 'confirmed' } : box))
    );
  };

  const handleDeleteBox = (index) => {
    setDraftBoxes((prev) => prev.filter((_, i) => i !== index));
  };

  const handleResetToAi = () => {
    setDraftBoxes(record?.peopleSummary?.boxes || []);
    setSaveError(null);
  };

  const handleSaveReview = async () => {
    const targetId = record.analysisId || record._id;
    if (!targetId) return;
    setSaving(true);
    setSaveError(null);

    try {
      const { data } = await saveThermalReview(targetId, { boxes: draftBoxes, notes });
      const updated = data?.record || data;
      if (updated && onRecordUpdated) {
        onRecordUpdated(updated);
      }
      setReviewMode(false);
    } catch (err) {
      setSaveError(extractApiErrorMessage(err, 'Failed to save human review.'));
    } finally {
      setSaving(false);
    }
  };

  const hasBoxes = activeBoxes.length > 0;
  const fallbackRows = Array.isArray(record.people) ? record.people : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[12px] font-semibold text-text-main uppercase tracking-wider">
            Annotated Detection Viewer &amp; Human Review
          </h3>
          {record.humanReview?.reviewed && (
            <p className="text-[11px] text-text-muted mt-0.5 tabular-nums">
              AI original: {record.peopleSummary?.confirmed ?? 0} confirmed + {record.peopleSummary?.possible ?? 0} possible (est.{' '}
              {record.peopleSummary?.estimated_min ?? 0} to {record.peopleSummary?.estimated_max ?? 0}) → Human verified:{' '}
              {record.humanReview.confirmed} confirmed + {record.humanReview.possible} possible
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {!reviewMode ? (
            <button
              type="button"
              onClick={() => setReviewMode(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border-dark bg-bg-charcoal hover:bg-bg-surface text-[12px] font-medium text-text-main transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5 text-brand" /> Review Mode
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleResetToAi}
                disabled={saving}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-border-dark bg-bg-charcoal hover:bg-bg-surface text-[12px] text-text-sec transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset AI Boxes
              </button>
              <button
                type="button"
                onClick={() => {
                  setReviewMode(false);
                  setDraftBoxes(initialBoxes);
                }}
                disabled={saving}
                className="px-2.5 py-1.5 rounded-md border border-border-dark bg-bg-charcoal text-[12px] text-text-sec hover:text-text-main"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveReview}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-brand hover:bg-brand-hover text-white text-[12px] font-semibold transition-colors disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save Review ({confirmedCount} confirmed + {possibleCount} possible)
              </button>
            </>
          )}
        </div>
      </div>

      {saveError && (
        <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] px-3 py-2 text-[12px]">
          {saveError}
        </div>
      )}

      <InteractiveImageViewer
        src={imageSrc}
        alt="Thermal detection annotated view"
        boxes={activeBoxes}
        imageWidth={record.peopleSummary?.imageWidth}
        imageHeight={record.peopleSummary?.imageHeight}
        isTrainedDetector={isTrainedDetector}
        reviewMode={reviewMode}
        onAddBox={handleAddBox}
        showLegend
      />

      {reviewMode && (
        <div className="bg-bg-surface border border-border-dark rounded-md p-3 space-y-2 print:hidden">
          <label className="block text-[11px] font-semibold text-text-sec uppercase tracking-wider">
            Reviewer Notes (optional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Added 3 overlapping background pedestrians verified by visual zoom"
            className="w-full px-3 py-1.5 rounded bg-bg-charcoal border border-border-dark text-[12px] text-text-main focus:outline-none focus:border-brand"
          />
        </div>
      )}

      {/* Numbered Detection Table */}
      <div className="bg-bg-charcoal border border-border-dark rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-border-dark bg-bg-surface flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-text-main uppercase tracking-wider">
            {hasBoxes
              ? `Bounding Box Detections (${activeBoxes.length})`
              : `AI Vision Breakdown (${fallbackRows.length})`}
          </span>
          <span className="text-[11px] text-text-muted">Temperature: {tempDisplay.text}</span>
        </div>

        {hasBoxes ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-dark bg-bg-surface/50 text-[11px] text-text-sec uppercase tracking-wider">
                  <th className="px-4 py-2.5 font-semibold">Box #</th>
                  <th className="px-4 py-2.5 font-semibold">Tier</th>
                  <th className="px-4 py-2.5 font-semibold">Detector Score</th>
                  <th className="px-4 py-2.5 font-semibold">Temperature</th>
                  {reviewMode && <th className="px-4 py-2.5 font-semibold text-right">Review Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-dark text-[12px]">
                {activeBoxes.map((box, idx) => (
                  <tr key={idx} className="hover:bg-bg-surface/40">
                    <td className="px-4 py-2.5 font-mono font-semibold text-text-main">#{idx + 1}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={box.tier} />
                    </td>
                    <td className="px-4 py-2.5 text-text-main tabular-nums">
                      {formatBoxConfidence(box, record)}
                    </td>
                    <td className="px-4 py-2.5 text-text-muted">{tempDisplay.text}</td>
                    {reviewMode && (
                      <td className="px-4 py-2.5 text-right space-x-2">
                        {box.tier === 'possible' && (
                          <button
                            type="button"
                            onClick={() => handleConfirmBox(idx)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] text-[11px] font-medium hover:opacity-90"
                          >
                            <Check className="w-3 h-3" /> Confirm
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteBox(idx)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] text-[11px] font-medium hover:opacity-90"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : fallbackRows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-dark bg-bg-surface/50 text-[11px] text-text-sec uppercase tracking-wider">
                  <th className="px-4 py-2.5 font-semibold">#</th>
                  <th className="px-4 py-2.5 font-semibold">Body Region</th>
                  <th className="px-4 py-2.5 font-semibold">Detector Score</th>
                  <th className="px-4 py-2.5 font-semibold">Temperature</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-dark text-[12px]">
                {fallbackRows.map((person, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-2.5 font-mono text-text-main">#{person.id || idx + 1}</td>
                    <td className="px-4 py-2.5 text-text-sec capitalize">{person.bodyRegion}</td>
                    <td className="px-4 py-2.5 text-text-muted">Not calibrated (LLM estimate)</td>
                    <td className="px-4 py-2.5 text-text-muted">{tempDisplay.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5 text-center text-[12px] text-text-muted">
            No boxes recorded. {reviewMode ? 'Click anywhere on the image above to mark missed people.' : 'Enable Review Mode to annotate manually.'}
          </div>
        )}
      </div>
    </div>
  );
};

export default ThermalReviewSection;
