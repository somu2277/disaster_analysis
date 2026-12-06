import React, { useEffect, useState, useMemo } from 'react';
import { Search, Loader2, ArrowRight } from 'lucide-react';
import { getThermalHistory } from '../services/thermalApi';
import { getDamageHistory } from '../services/damageApi';

import PageHeader from '../components/ui/PageHeader';
import StatusBadge from '../components/ui/StatusBadge';
import { EmptyState, ErrorState } from '../components/ui/StateComponents';
import HistoryDetailDrawer from '../components/shared/HistoryDetailDrawer';

const formatDate = (dateString) => {
  const options = { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' };
  return new Date(dateString).toLocaleDateString('en-GB', options);
};

const History = () => {
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'thermal' | 'damage'
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRecord, setSelectedRecord] = useState(null);

  const [thermalHistory, setThermalHistory] = useState([]);
  const [damageHistory, setDamageHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const [thermalRes, damageRes] = await Promise.all([
        getThermalHistory(),
        getDamageHistory()
      ]);
      setThermalHistory(thermalRes.data || []);
      setDamageHistory(damageRes.data || []);
    } catch (err) {
      setError('Failed to load history records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  const combinedHistory = useMemo(() => {
    let combined = [
      ...thermalHistory.map((item) => ({ ...item, _type: 'thermal' })),
      ...damageHistory.map((item) => ({ ...item, _type: 'damage' }))
    ];

    if (activeFilter !== 'all') {
      combined = combined.filter((item) => item._type === activeFilter);
    }

    if (searchQuery.trim() !== '') {
      const query = searchQuery.toLowerCase();
      combined = combined.filter((item) => {
        const dateStr = formatDate(item.createdAt).toLowerCase();
        if (item._type === 'thermal') {
          return (
            dateStr.includes(query) ||
            item.overallStatus?.toLowerCase().includes(query) ||
            item.aiExplanation?.toLowerCase().includes(query)
          );
        }
        return (
          dateStr.includes(query) ||
          String(item.totalBuildings).includes(query) ||
          String(item.damagedBuildings).includes(query)
        );
      });
    }

    combined.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return combined;
  }, [thermalHistory, damageHistory, activeFilter, searchQuery]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <PageHeader
        title="Analysis History"
        description="Review past thermal detections and building damage intelligence reports."
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Filters */}
        <div className="flex bg-bg-charcoal border border-border-dark rounded-md p-1 overflow-x-auto max-w-full">
          <FilterButton active={activeFilter === 'all'} onClick={() => setActiveFilter('all')}>
            All Records
          </FilterButton>
          <FilterButton active={activeFilter === 'thermal'} onClick={() => setActiveFilter('thermal')}>
            Thermal
          </FilterButton>
          <FilterButton active={activeFilter === 'damage'} onClick={() => setActiveFilter('damage')}>
            Building Damage
          </FilterButton>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            placeholder="Search records..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-bg-charcoal border border-border-dark rounded-md py-2 pl-9 pr-4 text-[13px] text-text-main placeholder:text-text-muted focus:outline-none focus:border-brand/50 transition-colors"
          />
        </div>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={fetchHistory} />
      ) : loading ? (
        <div className="bg-bg-charcoal border border-border-dark rounded-lg h-[360px] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-brand" />
        </div>
      ) : combinedHistory.length === 0 ? (
        <div className="bg-bg-charcoal border border-border-dark rounded-lg">
          <EmptyState
            title="No records found"
            description={searchQuery ? 'No analyses match your search criteria.' : 'No analyses have been performed yet.'}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Desktop Table View */}
          <div className="hidden md:block bg-bg-charcoal border border-border-dark rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-bg-surface border-b border-border-dark text-text-sec text-[11px] uppercase tracking-wider">
                    <th className="px-5 py-3.5 font-semibold">Date</th>
                    <th className="px-5 py-3.5 font-semibold">Type</th>
                    <th className="px-5 py-3.5 font-semibold">Result Summary</th>
                    <th className="px-5 py-3.5 font-semibold">Status</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-dark">
                  {combinedHistory.map((item) => (
                    <tr
                      key={item._id}
                      className="hover:bg-brand/5 transition-colors group cursor-pointer"
                      onClick={() => setSelectedRecord(item)}
                    >
                      <td className="px-5 py-4 text-[13px] text-text-sec whitespace-nowrap">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="px-5 py-4">
                        {item._type === 'thermal' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border bg-brand-soft text-brand border-brand/25">
                            Thermal
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border bg-bg-surface text-text-main border-border-dark">
                            Building Damage
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-[13px] text-text-sec">
                        {item._type === 'thermal' ? (
                          <span className="font-medium text-text-main">{item.peopleDetected} people detected</span>
                        ) : (
                          <span className="font-medium text-text-main">
                            {item.damagedBuildings} / {item.totalBuildings} damaged ({Math.round(item.overallDamageRate)}%)
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status="COMPLETED" />
                      </td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRecord(item);
                          }}
                          className="text-text-muted group-hover:text-brand transition-colors inline-flex items-center gap-1.5 text-[13px] font-medium"
                        >
                          View <ArrowRight className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-border-dark p-4 bg-bg-surface flex items-center justify-between text-[11px] text-text-muted">
              <span>Showing {combinedHistory.length} records</span>
            </div>
          </div>

          {/* Mobile Card View */}
          <div className="md:hidden space-y-3">
            {combinedHistory.map((item) => (
              <div
                key={item._id}
                onClick={() => setSelectedRecord(item)}
                className="bg-bg-charcoal border border-border-dark rounded-lg p-4 space-y-3 active:border-brand transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  {item._type === 'thermal' ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border bg-brand-soft text-brand border-brand/25">
                      Thermal
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border bg-bg-surface text-text-main border-border-dark">
                      Building Damage
                    </span>
                  )}
                  <StatusBadge status="COMPLETED" />
                </div>

                <div className="text-[14px] font-medium text-text-main">
                  {item._type === 'thermal'
                    ? `${item.peopleDetected} people detected`
                    : `${item.damagedBuildings} / ${item.totalBuildings} damaged (${Math.round(item.overallDamageRate)}%)`}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border-dark text-[12px]">
                  <span className="text-text-muted">{formatDate(item.createdAt)}</span>
                  <span className="text-brand font-semibold inline-flex items-center gap-1">
                    View <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            ))}
            <div className="text-center text-[11px] text-text-muted pt-1">
              Showing {combinedHistory.length} records
            </div>
          </div>
        </div>
      )}

      {selectedRecord && (
        <HistoryDetailDrawer item={selectedRecord} onClose={() => setSelectedRecord(null)} />
      )}
    </div>
  );
};

const FilterButton = ({ active, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={`px-3.5 py-1.5 rounded text-[13px] font-medium whitespace-nowrap transition-colors ${
      active ? 'bg-brand-soft text-brand' : 'text-text-sec hover:text-text-main'
    }`}
  >
    {children}
  </button>
);

export default History;
