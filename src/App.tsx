/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import type {
  ConsultationRecord,
  ConsultationType,
  DashboardSummary,
} from './types/clinical';
import {
  fetchConsultationById,
  fetchConsultations,
  fetchDashboardSummary,
  readCachedRecords,
  resetDemoRecords,
} from './services/api';
import { AppShell, type AppRoute } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { NewConsultationView } from './components/NewConsultationView';
import { ConsultationHistoryView } from './components/ConsultationHistoryView';
import { ConsultationReviewView } from './components/ConsultationReviewView';

export default function App() {
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [presetType, setPresetType] =
    useState<ConsultationType>('surgical_consent');

  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [records, setRecords] = useState<ConsultationRecord[]>(() =>
    readCachedRecords()
  );
  const [selectedRecord, setSelectedRecord] =
    useState<ConsultationRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryData, listData] = await Promise.all([
        fetchDashboardSummary(),
        fetchConsultations(),
      ]);
      setDashboard(summaryData);
      setRecords(listData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load consultation workspace data.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleNavigate = (nextRoute: AppRoute) => {
    setRoute(nextRoute);
    if (nextRoute === 'dashboard' || nextRoute === 'history') {
      void loadWorkspaceData();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartConsultation = (type?: ConsultationType) => {
    setPresetType(type ?? 'surgical_consent');
    setRoute('new-consultation');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenRecord = async (id: string) => {
    const existing = records.find((r) => r.id === id);
    if (existing) {
      setSelectedRecord(existing);
      setRoute('review');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    try {
      const fresh = await fetchConsultationById(id);
      setSelectedRecord(fresh);
      setRoute('review');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load consultation record.'
      );
    }
  };

  const handleConsultationCreated = (created: ConsultationRecord) => {
    setSelectedRecord(created);
    setRoute('review');
    void loadWorkspaceData();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRecordUpdated = (updated: ConsultationRecord) => {
    setSelectedRecord(updated);
    setRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    void loadWorkspaceData();
  };

  const handleResetDemoData = async () => {
    const freshRecords = await resetDemoRecords();
    setRecords(freshRecords);
    setSelectedRecord(null);
    await loadWorkspaceData();
  };

  const breadcrumbTrail = (() => {
    if (route === 'dashboard') return ['VoiceBridge', 'Overview'];
    if (route === 'new-consultation') return ['VoiceBridge', 'New Consultation'];
    if (route === 'history') return ['VoiceBridge', 'Consultation Records'];
    return [
      'VoiceBridge',
      'Consultation Records',
      selectedRecord ? selectedRecord.encounterId : 'Review',
    ];
  })();

  const pendingReviewCount =
    (dashboard?.pendingDoctorReviews ?? 0) + (dashboard?.inReviewCount ?? 0);

  return (
    <AppShell
      activeRoute={route}
      breadcrumbTrail={breadcrumbTrail}
      pendingReviewCount={pendingReviewCount}
      onNavigate={handleNavigate}
    >
      {route === 'dashboard' && (
        <DashboardView
          summary={dashboard}
          loading={loading}
          error={error}
          onRefresh={() => void loadWorkspaceData()}
          onStartConsultation={handleStartConsultation}
          onOpenRecord={(id) => void handleOpenRecord(id)}
          onViewAllHistory={() => handleNavigate('history')}
        />
      )}

      {route === 'new-consultation' && (
        <NewConsultationView
          initialType={presetType}
          onCancel={() => handleNavigate('dashboard')}
          onConsultationCreated={handleConsultationCreated}
        />
      )}

      {route === 'history' && (
        <ConsultationHistoryView
          records={records}
          loading={loading}
          onOpenRecord={(id) => void handleOpenRecord(id)}
          onStartConsultation={() => handleStartConsultation()}
          onResetDemoData={handleResetDemoData}
        />
      )}

      {route === 'review' && selectedRecord && (
        <ConsultationReviewView
          record={selectedRecord}
          onBack={() => handleNavigate('history')}
          onRecordUpdated={handleRecordUpdated}
        />
      )}
    </AppShell>
  );
}
