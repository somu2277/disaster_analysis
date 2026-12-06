import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, Building, Users, AlertTriangle, RefreshCw } from 'lucide-react';
import { getDashboardStats } from '../services/dashboardApi';
import { getThermalHistory } from '../services/thermalApi';
import { getDamageHistory } from '../services/damageApi';

import PageHeader from '../components/ui/PageHeader';
import KpiCard from '../components/ui/KpiCard';
import ModuleCard from '../components/ui/ModuleCard';
import RecentAnalysisTable from '../components/shared/RecentAnalysisTable';
import HistoryDetailDrawer from '../components/shared/HistoryDetailDrawer';
import { ScanActivityChart, SeverityDistributionChart } from '../components/shared/DisasterCharts';
import { ErrorState } from '../components/ui/StateComponents';

const Dashboard = () => {
  const [stats, setStats] = useState(null);
  const [recentHistory, setRecentHistory] = useState([]);
  const [damageRecords, setDamageRecords] = useState([]);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [lastFetchedAt, setLastFetchedAt] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  const fetchDashboardData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, thermalRes, damageRes] = await Promise.all([
        getDashboardStats(),
        getThermalHistory(),
        getDamageHistory()
      ]);

      setStats(statsRes.data);
      const thermalItems = (thermalRes.data || []).map((item) => ({ ...item, _type: 'thermal' }));
      const damageItems = (damageRes.data || []).map((item) => ({ ...item, _type: 'damage' }));
      setDamageRecords(damageItems);

      const combined = [...thermalItems, ...damageItems];
      combined.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      setRecentHistory(combined.slice(0, 8));
      setLastFetchedAt(new Date());
    } catch (err) {
      setError('Failed to load dashboard statistics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const aggregateSeverity = useMemo(() => {
    return damageRecords.reduce(
      (acc, record) => ({
        noDamage: acc.noDamage + (Number(record.noDamage) || 0),
        low: acc.low + (Number(record.lowDamage) || 0),
        medium: acc.medium + (Number(record.mediumDamage) || 0),
        high: acc.high + (Number(record.highDamage) || 0),
        uncertain: acc.uncertain + (Number(record.uncertain) || 0)
      }),
      { noDamage: 0, low: 0, medium: 0, high: 0, uncertain: 0 }
    );
  }, [damageRecords]);

  const handleRowClick = (item, type) => {
    setSelectedRecord({ ...item, _type: item._type || type });
  };

  const rightHeaderContent = (
    <div className="flex items-center gap-3 text-[12px] text-text-muted">
      <div className="flex flex-col items-start md:items-end">
        <span>Last updated</span>
        <span className="text-text-main font-medium tabular-nums">
          {lastFetchedAt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })},{' '}
          {lastFetchedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>
      <button
        type="button"
        onClick={fetchDashboardData}
        className="p-2 bg-bg-charcoal border border-border-dark hover:bg-bg-surface rounded-md transition-colors text-text-sec hover:text-text-main"
        title="Refresh Data"
        aria-label="Refresh dashboard data"
      >
        <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-brand' : ''}`} />
      </button>
    </div>
  );

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-300">
      <PageHeader
        title="Operational Overview"
        description="Monitor thermal human detections and structural damage assessments from one command workspace."
        rightContent={rightHeaderContent}
      />

      {error ? (
        <ErrorState message={error} onRetry={fetchDashboardData} />
      ) : (
        <>
          {/* KPI Section */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              title="People Detected"
              value={stats ? stats.peopleDetected : 0}
              subtitle={`Across ${stats?.thermalAnalyses || 0} thermal scans`}
              icon={Users}
              isLoading={loading}
            />
            <KpiCard
              title="Buildings Analyzed"
              value={stats ? stats.buildingsAnalyzed : 0}
              subtitle={`Across ${stats?.damageAnalyses || 0} assessments`}
              icon={Building}
              isLoading={loading}
            />
            <KpiCard
              title="Damaged Buildings"
              value={stats ? stats.damagedBuildings : 0}
              subtitle={`Avg. visual rate ${stats?.averageDamageRate || 0}%`}
              icon={AlertTriangle}
              isLoading={loading}
            />
            <KpiCard
              title="High Damage"
              value={stats ? stats.highDamageBuildings : 0}
              subtitle="Critical structural failure"
              icon={Activity}
              highlight={(stats?.highDamageBuildings || 0) > 0}
              isLoading={loading}
            />
          </div>

          {/* Operational Analytics Section */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
            <div className="lg:col-span-7 bg-bg-charcoal border border-border-dark rounded-lg p-5 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-[12px] font-semibold text-text-main uppercase tracking-wider">
                    Recent Scan Telemetry
                  </h2>
                  <p className="text-[12px] text-text-muted mt-0.5">
                    Detections across latest thermal and building assessments
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-text-sec">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-[2px] bg-brand" /> People
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-[2px] bg-[#6B7280]" /> Damaged Bldgs
                  </span>
                </div>
              </div>
              <ScanActivityChart records={recentHistory} height={210} />
            </div>

            <div className="lg:col-span-5 bg-bg-charcoal border border-border-dark rounded-lg p-5 flex flex-col">
              <div className="mb-4">
                <h2 className="text-[12px] font-semibold text-text-main uppercase tracking-wider">
                  Cumulative Damage Severity
                </h2>
                <p className="text-[12px] text-text-muted mt-0.5">
                  Aggregated distribution across all assessed buildings
                </p>
              </div>
              <SeverityDistributionChart counts={aggregateSeverity} height={210} />
            </div>
          </div>

          {/* Analysis Modules Section */}
          <div>
            <h2 className="text-[12px] font-semibold text-text-sec mb-4 uppercase tracking-wider">
              Analysis Modules
            </h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
              <ModuleCard
                title="Thermal Detection"
                subtitle="People & Temperature Analysis"
                description="Analyze thermal imagery to identify people and extract reliable temperature information when available."
                capabilities={[
                  'Person detection',
                  'Thermal pattern analysis',
                  'Temperature availability',
                  'Attention classification'
                ]}
                lastAnalysis={stats?.thermalAnalyses > 0 ? `${stats.thermalAnalyses} total scans` : 'No analysis yet'}
                linkTo="/thermal-detection"
                icon={Activity}
              />
              <ModuleCard
                title="Building Damage"
                subtitle="Structural Damage Assessment"
                description="Compare pre-disaster and post-disaster imagery to classify buildings and estimate visual damage rates."
                capabilities={[
                  'Before / after comparison',
                  'Building detection',
                  'Damage classification',
                  'Damage statistics'
                ]}
                lastAnalysis={stats?.damageAnalyses > 0 ? `${stats.damageAnalyses} total assessments` : 'No analysis yet'}
                linkTo="/building-damage"
                icon={Building}
              />
            </div>
          </div>

          {/* Recent Analysis Section */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[12px] font-semibold text-text-sec uppercase tracking-wider">
                Recent Analysis
              </h2>
              <button
                type="button"
                onClick={() => navigate('/history')}
                className="text-[12px] font-semibold text-brand hover:text-brand-hover transition-colors"
              >
                View All
              </button>
            </div>

            {!loading && recentHistory.length === 0 ? (
              <div className="p-8 border border-border-dark rounded-lg text-center bg-bg-charcoal">
                <p className="text-[14px] text-text-sec mb-4">No analyses have been performed yet.</p>
                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/thermal-detection')}
                    className="px-4 py-2 bg-brand hover:bg-brand-hover rounded text-[13px] font-medium text-white transition-colors"
                  >
                    Run Thermal Scan
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/building-damage')}
                    className="px-4 py-2 bg-bg-surface border border-border-dark hover:bg-border-dark rounded text-[13px] font-medium text-text-main transition-colors"
                  >
                    Run Damage Assessment
                  </button>
                </div>
              </div>
            ) : (
              <RecentAnalysisTable data={recentHistory.slice(0, 5)} onRowClick={handleRowClick} />
            )}
          </div>
        </>
      )}

      {selectedRecord && (
        <HistoryDetailDrawer item={selectedRecord} onClose={() => setSelectedRecord(null)} />
      )}
    </div>
  );
};

export default Dashboard;
