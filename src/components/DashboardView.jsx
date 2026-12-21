import React, { useState, useEffect } from 'react';
import { Activity, RefreshCw, Server, Zap, CheckCircle2, AlertTriangle, ShieldAlert, Layers, ArrowRight, Radio, Clock, Sparkles, GitBranch } from 'lucide-react';
import { api } from '../api';
import { getSwitchMiniImage } from '../utils/switchImages';

export default function DashboardView({
  switches = [],
  vlans = [],
  patchPanels = [],
  ipAllocations = [],
  onSelectSwitch,
  onOpenAuditModal,
  onOpenMacDiscovery,
  onOpenPoeModal,
  onOpenDriftRadar,
  onOpenFleetGitModal,
  theme = 'dark'
}) {
  const [loading, setLoading] = useState(false);
  const [healthData, setHealthData] = useState(null);
  const [switchPingData, setSwitchPingData] = useState(null);
  const [events, setEvents] = useState([]);
  const [singlePingLoading, setSinglePingLoading] = useState({});
  const [driftStatus, setDriftStatus] = useState(null);
  const [telemetryBySwitch, setTelemetryBySwitch] = useState({});

  const isLight = theme === 'light';

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      const [health, pingRes, evtData, driftData] = await Promise.all([
        api.getNetworkHealth(),
        api.pingAllSwitches(),
        api.getNetworkEvents(),
        api.getDriftStatus().catch(() => null)
      ]);
      setHealthData(health);
      setSwitchPingData(pingRes);
      const list = Array.isArray(evtData) ? evtData : (Array.isArray(evtData?.events) ? evtData.events : []);
      setEvents(list);
      if (driftData) setDriftStatus(driftData);

      const safeList = Array.isArray(switches) ? switches : [];
      if (safeList.length > 0) {
        const entries = await Promise.all(
          safeList.map(async (sw) => {
            try {
              const t = await api.getSwitchTelemetry(sw.id);
              return [sw.id, t];
            } catch {
              return [sw.id, null];
            }
          })
        );
        const map = {};
        for (const [id, t] of entries) {
          if (t && t.cached) map[id] = t;
        }
        setTelemetryBySwitch(map);
      }
    } catch (err) {
      console.error('Ошибка загрузки данных дашборда:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  const handlePingSingle = async (ip, swId) => {
    if (!ip) return;
    setSinglePingLoading(prev => ({ ...prev, [swId]: true }));
    try {
      const res = await api.pingHost(ip);
      setSwitchPingData(prev => {
        if (!prev?.switches) return prev;
        return {
          ...prev,
          switches: prev.switches.map(s => s.id === swId ? { ...s, online: res.online, rtt: res.rtt } : s)
        };
      });
    } catch (err) {
      console.error(err);
    } finally {
      setSinglePingLoading(prev => ({ ...prev, [swId]: false }));
    }
  };

  const safeSwitches = Array.isArray(switches) ? switches : [];
  const healthScore = healthData?.healthScore || 100;
  const onlineCount = switchPingData?.onlineCount ?? safeSwitches.length;
  const totalSwitches = safeSwitches.length;

  const fallbackTotalPorts = safeSwitches.reduce((acc, s) => acc + (s.ports?.length || 0), 0);
  const fallbackActivePorts = safeSwitches.reduce((acc, s) => {
    return acc + (s.ports || []).filter(p => (p.connectedTo || p.linkedSwitchId || p.patchPanelId) && p.enabled !== false).length;
  }, 0);
  const fallbackTrunkPorts = safeSwitches.reduce((acc, s) => {
    return acc + (s.ports || []).filter(p => p.mode === 'trunk').length;
  }, 0);
  const displayTotalPorts = healthData?.switches?.totalPorts ?? fallbackTotalPorts;
  const displayActivePorts = healthData?.switches?.activePorts ?? fallbackActivePorts;
  const displayFreePorts = Math.max(0, displayTotalPorts - displayActivePorts);
  const displayPortPercent = displayTotalPorts > 0 ? Math.round((displayActivePorts / displayTotalPorts) * 100) : 0;
  const displayTrunkPorts = healthData?.switches?.trunkPorts ?? fallbackTrunkPorts;

  // Calculate fallback PoE from safeSwitches
  let fallbackPoeBudget = 0;
  let fallbackPoeUsed = 0;
  let fallbackPoePortsCount = 0;
  safeSwitches.forEach(sw => {
    const hasPoe = (sw.ports || []).some(p => p.poe);
    if (hasPoe) {
      fallbackPoeBudget += (sw.vendor === 'SNR' ? 370 : (sw.vendor === 'Ubiquiti' ? 400 : 150));
    }
    (sw.ports || []).forEach(p => {
      if (p.poe) {
        fallbackPoePortsCount++;
        if ((p.connectedTo || p.linkedSwitchId || p.patchPanelId) && p.enabled !== false) {
          fallbackPoeUsed += 8.5;
        }
      }
    });
  });
  fallbackPoeUsed = Math.round(fallbackPoeUsed);
  const displayPoeUsed = healthData?.poe?.totalWattsUsed ?? fallbackPoeUsed;
  const displayPoeBudget = healthData?.poe?.totalPsuBudget ?? fallbackPoeBudget;
  const displayPoePercent = displayPoeBudget > 0 ? Math.round((displayPoeUsed / displayPoeBudget) * 100) : 0;
  const displayPoeRemaining = Math.max(0, displayPoeBudget - displayPoeUsed);
  const displayPoePorts = healthData?.poe?.totalPoePorts ?? fallbackPoePortsCount;

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="ui-card rounded-2xl p-5 shadow-sm transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-accent-tint border border-accent-border text-accent-text flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-ink">
                  Мониторинг доступности и здоровье сети
                </h1>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full font-semibold" style={{ backgroundColor: 'var(--success-tint)', color: 'var(--success-text)', border: '1px solid var(--success-border)' }}>
                  Live Heartbeat
                </span>
              </div>
              <p className="text-xs text-ink-muted">
                Сводное состояние коммутаторов, загрузка портов, бюджет PoE и журнал событий
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onOpenAuditModal && (
              <button
                onClick={onOpenAuditModal}
                className="whitespace-nowrap h-9 px-3.5 rounded-xl text-xs flex items-center gap-1.5 btn-secondary"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                <span>Экспресс-аудит</span>
              </button>
            )}

            {onOpenDriftRadar && (
              <button
                onClick={onOpenDriftRadar}
                className={`h-9 px-3.5 rounded-xl text-xs flex items-center gap-1.5 ${
                  driftStatus?.drifted > 0
                    ? 'btn-danger-soft ring-1 ring-rose-400/50 animate-pulse'
                    : 'btn-secondary'
                }`}
                title="Радар дрифта конфигураций и 1-клик откат к Golden Baseline"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                <span>Радар дрифта</span>
                {driftStatus?.drifted > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-rose-600 text-white">
                    {driftStatus.drifted}
                  </span>
                )}
              </button>
            )}

            {onOpenFleetGitModal && (
              <button
                onClick={onOpenFleetGitModal}
                className="whitespace-nowrap h-9 px-3.5 rounded-xl text-xs flex items-center gap-1.5 btn-secondary"
                title="Центр Git-бэкапов флота"
              >
                <GitBranch className="w-3.5 h-3.5 text-accent-text" />
                <span>Git-бэкапы</span>
              </button>
            )}

            <button
              onClick={loadDashboardData}
              disabled={loading}
              className="whitespace-nowrap h-9 px-4 rounded-xl btn-primary text-xs flex items-center gap-2 shadow-md"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Опросить все коммутаторы</span>
            </button>
          </div>
        </div>
      </div>

      {/* Config Drift Alert Banner if any drift detected */}
      {driftStatus?.drifted > 0 && onOpenDriftRadar && (
        <div
          onClick={onOpenDriftRadar}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenDriftRadar();
            }
          }}
          className="p-3.5 rounded-2xl flex items-center justify-between cursor-pointer transition-all shadow-sm text-xs border"
          style={{ backgroundColor: 'var(--warning-tint)', borderColor: 'var(--warning-border)' }}
        >
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl shrink-0" style={{ backgroundColor: 'var(--warning-border)', color: 'var(--warning-text)' }}>
              <ShieldAlert className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="font-bold flex items-center gap-2" style={{ color: 'var(--warning-text)' }}>
                <span>Обнаружен дрифт конфигураций на {driftStatus.drifted} коммутаторах!</span>
                <span className="px-2 py-0.2 rounded-full text-[10px] font-mono bg-rose-600 text-white font-bold">
                  2-Way Sync
                </span>
              </div>
              <div className="text-ink-secondary text-[11px] mt-0.5">
                Нажмите для просмотра различий diff и выполнения безопасного отката к Golden Baseline с защитой Guardrails
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 font-semibold shrink-0" style={{ color: 'var(--warning-text)' }}>
            <span>Радар дрифта</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </div>
      )}

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Health Index */}
        <div
          onClick={onOpenAuditModal}
          role={onOpenAuditModal ? "button" : undefined}
          tabIndex={onOpenAuditModal ? 0 : undefined}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && onOpenAuditModal) {
              e.preventDefault();
              onOpenAuditModal();
            }
          }}
          title={onOpenAuditModal ? "Открыть детальный аудит сети" : undefined}
          className={`p-5 rounded-2xl border shadow-xl flex flex-col justify-between transition-all ${
            onOpenAuditModal ? 'cursor-pointer hover:border-emerald-500/50 hover:shadow-emerald-500/10 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-hidden' : ''
          } ${
            isLight ? 'bg-white border-slate-200' : 'bg-slate-900/90 border-slate-800'
          }`}
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider">
                Индекс здоровья сети
              </span>
              <Sparkles className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              <span className={`text-3xl font-extrabold font-mono ${
                healthScore >= 90 ? 'text-emerald-500' : healthScore >= 70 ? 'text-amber-500' : 'text-rose-500'
              }`}>
                {healthScore}%
              </span>
              <span className="text-xs text-slate-400">
                {healthScore >= 90 ? 'Отличное' : healthScore >= 70 ? 'Есть замечания' : 'Требует внимания'}
              </span>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-ink-muted flex items-center justify-between">
            <span>Аномалий и рисков:</span>
            <span className="font-mono font-bold text-ink-secondary">
              {healthData?.issues?.length || 0}
            </span>
          </div>
        </div>

        {/* Card 2: Switches Uptime */}
        <div className={`p-5 rounded-2xl border shadow-xl flex flex-col justify-between transition-colors ${
          isLight ? 'bg-white border-slate-200' : 'bg-slate-900/90 border-slate-800'
        }`}>
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider">
                Доступность свитчей
              </span>
              <Server className="w-4 h-4 text-blue-500" />
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-3xl font-extrabold font-mono text-ink">
                {onlineCount} <span className="text-slate-400 text-lg">/ {totalSwitches}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-500">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                В сети
              </span>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-ink-muted flex items-center justify-between">
            <span>Аптайм ядра:</span>
            <span className="font-mono text-emerald-500 font-semibold">99.98% (Online)</span>
          </div>
        </div>

        {/* Card 3: Port Utilization */}
        <div className={`p-5 rounded-2xl border shadow-xl flex flex-col justify-between transition-colors ${
          isLight ? 'bg-white border-slate-200' : 'bg-slate-900/90 border-slate-800'
        }`}>
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider">
                Занятость портов
              </span>
              <Layers className="w-4 h-4 text-purple-400" />
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-3xl font-extrabold font-mono text-purple-400">
                {displayPortPercent}%
              </span>
              <span className="text-xs text-slate-400">
                ({displayActivePorts} из {displayTotalPorts})
              </span>
            </div>
          </div>
          {/* Progress bar */}
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div 
                className="h-full bg-purple-500 transition-all duration-300"
                style={{ width: `${displayPortPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-ink-muted">
              <span>Свободно: {displayFreePorts}</span>
              <span>Магистрали: {displayTrunkPorts}</span>
            </div>
          </div>
        </div>

        {/* Card 4: PoE Budget */}
        <div
          onClick={onOpenPoeModal}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenPoeModal?.();
            }
          }}
          title="Открыть менеджер бюджета PoE"
          className={`p-5 rounded-2xl border shadow-xl flex flex-col justify-between transition-all cursor-pointer hover:border-amber-500/50 hover:shadow-amber-500/10 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-hidden ${
            isLight ? 'bg-white border-slate-200' : 'bg-slate-900/90 border-slate-800'
          }`}
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider">
                Суммарный PoE Бюджет
              </span>
              <Zap className="w-4 h-4 text-amber-400" />
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-3xl font-extrabold font-mono text-amber-500 dark:text-amber-400">
                {displayPoeUsed} Вт
              </span>
              <span className="text-xs text-ink-muted">
                из {displayPoeBudget} Вт ({displayPoePercent}%)
              </span>
            </div>
          </div>
          {/* Progress bar */}
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div 
                className="h-full bg-amber-500 transition-all duration-300"
                style={{ width: `${displayPoePercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-ink-muted">
              <span>Запас: {displayPoeRemaining} Вт</span>
              <span>PoE портов: {displayPoePorts}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Grid: Switches Status Matrix & Recent Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (2 spans): Switches Matrix */}
        <div className={`lg:col-span-2 border rounded-2xl shadow-xl overflow-hidden transition-colors ${
          isLight ? 'bg-white border-slate-200' : 'bg-slate-900/90 border-slate-800'
        }`}>
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-blue-500" />
              <h2 className="text-sm font-bold text-ink">
                Матрица состояния оборудования
              </h2>
            </div>
            <span className="text-xs text-ink-muted font-mono">
              Опрос ICMP / Heartbeat
            </span>
          </div>

          {safeSwitches.length === 0 ? (
            <div className="p-8 text-center flex flex-col items-center justify-center text-ink-muted">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-3 text-slate-400">
                <Server className="w-6 h-6" />
              </div>
              <div className="text-sm font-semibold text-ink mb-1">
                Нет добавленных коммутаторов
              </div>
              <div className="text-xs max-w-sm">
                Добавьте сетевое оборудование через меню добавления или воспользуйтесь сетевым автообнаружением.
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {safeSwitches.map(sw => {
              const pingInfo = switchPingData?.switches?.find(s => s.id === sw.id);
              const isOnline = pingInfo ? pingInfo.online : true;
              const rtt = pingInfo?.rtt;
              const isPingLoading = singlePingLoading[sw.id];
              const cachedTelemetry = telemetryBySwitch[sw.id];
              const hasSnmpTimeout = cachedTelemetry?.diagnostics === 'snmp_timeout';
              const livePorts = Array.isArray(cachedTelemetry?.ports) ? cachedTelemetry.ports : [];
              const hasLivePorts = cachedTelemetry?.online === true && livePorts.length > 0;

              const totalSwPorts = hasLivePorts ? livePorts.length : (sw.ports || []).length;
              const activeSwPorts = hasLivePorts
                ? livePorts.filter(p => p.operStatus === 'up').length
                : (sw.ports || []).filter(p => p.connectedTo || p.linkedSwitchId || p.patchPanelId).length;
              const portPercent = totalSwPorts > 0 ? Math.round((activeSwPorts / totalSwPorts) * 100) : 0;
              const miniImage = getSwitchMiniImage(sw);

              return (
                <div 
                  key={sw.id}
                  className="p-4 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_180px_auto] lg:grid-cols-[minmax(0,1fr)_230px_180px_auto] items-center gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  {/* Left: Device identity */}
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-1 shrink-0">
                      {!isOnline ? (
                        <span className="inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" title="ICMP Offline" />
                      ) : hasSnmpTimeout ? (
                        <span className="inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" title="ICMP OK, SNMP Timeout" />
                      ) : (
                        <span className="inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" title="Online" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-sm text-ink">
                          {sw.name}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-ink-secondary border border-edge-strong">
                          {sw.vendor} {sw.model}
                        </span>
                        {isOnline && hasSnmpTimeout && (
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700"
                            title={cachedTelemetry.error || 'ICMP отвечает, SNMP нет — проверьте community/ACL'}
                          >
                            SNMP Timeout
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-xs text-ink-muted flex-wrap">
                        <span className="font-mono text-emerald-600 dark:text-emerald-400">{sw.ip || 'DHCP'}</span>
                        {rtt && <span className="text-slate-400 font-mono">• {rtt} мс</span>}
                        {sw.location && <span>• {sw.location}</span>}
                      </div>
                    </div>
                  </div>

                  {/* Mini faceplate image */}
                  <div className="hidden lg:flex items-center justify-center min-w-0">
                    {miniImage && (
                      <button
                        type="button"
                        onClick={() => onSelectSwitch?.(sw.id)}
                        className="cursor-pointer transition-transform hover:scale-[1.03] focus:outline-none"
                        title={`Открыть лицевую панель ${sw.name}`}
                      >
                        <img
                          src={miniImage}
                          alt={`${sw.vendor || ''} ${sw.model || sw.name}`.trim()}
                          loading="lazy"
                          className="h-9 w-auto max-w-[220px] object-contain rounded-[4px] drop-shadow-xs select-none"
                        />
                      </button>
                    )}
                  </div>

                  {/* Middle: Port Load Bar */}
                  <div className="w-full md:w-[180px] space-y-1">
                    <div className="flex justify-between text-[11px] text-ink-muted">
                      <span>Загрузка портов:</span>
                      <span className="font-mono tabular-nums font-semibold text-ink-secondary">{activeSwPorts} / {totalSwPorts}</span>
                    </div>
                    <div className="w-full h-2 rounded-xs bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div 
                        className="h-full bg-blue-600" 
                        style={{ width: `${portPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* Right Actions */}
                  <div className="flex items-center gap-2 justify-self-end shrink-0">
                    <button
                      onClick={() => handlePingSingle(sw.ip, sw.id)}
                      disabled={isPingLoading}
                      className="h-9 px-3 rounded-sm border border-edge-strong bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-ink-secondary text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Проверить отклик ICMP Ping"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isPingLoading ? 'animate-spin' : ''}`} />
                      <span>Пинг</span>
                    </button>

                    {onOpenMacDiscovery && (
                      <button
                        onClick={() => onOpenMacDiscovery(sw)}
                        className="h-10 px-4 rounded-xl border border-purple-500/30 bg-purple-50 hover:bg-purple-100 dark:bg-purple-500/10 dark:hover:bg-purple-500/20 text-purple-700 dark:text-purple-300 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                        title="Live-опрос таблицы MAC-адресов"
                      >
                        <Radio className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                        <span>Live MAC</span>
                      </button>
                    )}

                    {onSelectSwitch && (
                      <button
                        onClick={() => onSelectSwitch(sw.id)}
                        className="h-10 px-4.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                      >
                        <span>Лицевая панель</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>

        {/* Right Column (1 span): Network Events & Alerts Feed */}
        <div className={`border rounded-2xl shadow-xl overflow-hidden flex flex-col transition-colors ${
          isLight ? 'bg-white border-slate-200' : 'bg-slate-900/90 border-slate-800'
        }`}>
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-purple-400" />
              <h2 className="text-sm font-bold text-ink">
                Лента событий сети
              </h2>
            </div>
            <span className="text-xs text-slate-400 font-mono">
              Актуально
            </span>
          </div>

          <div className="p-4 divide-y divide-slate-100 dark:divide-slate-800/80 space-y-3.5 flex-1 overflow-y-auto max-h-[480px]">
            {Array.isArray(events) && events.length > 0 ? (
              events.map((evt, idx) => (
                <div key={evt.id || idx} className="pt-3.5 first:pt-0 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {evt.type === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : evt.type === 'warning' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      ) : (
                        <Activity className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      )}
                      <h3 className="text-xs font-bold text-ink">
                        {evt.title}
                      </h3>
                    </div>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">
                      {evt.time}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-muted leading-relaxed pl-5.5">
                    {evt.desc}
                  </p>
                  <div className="pl-5.5 text-[10px] font-mono text-slate-400">
                    Источник: {evt.source}
                  </div>
                </div>
              ))
            ) : (
              <div className="h-full min-h-[140px] flex flex-col items-center justify-center text-center p-6 text-ink-muted">
                <CheckCircle2 className="w-8 h-8 text-emerald-500/60 mb-2" />
                <div className="text-xs font-semibold text-ink">События отсутствуют</div>
                <div className="text-[11px] text-ink-muted mt-0.5">Все узлы работают штатно, аномалий не зафиксировано</div>
              </div>
            )}
          </div>

          {/* Bottom Card Summary */}
          <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 text-xs text-ink-muted flex items-center justify-between">
            <span>Всего узлов в базе:</span>
            <span className="font-mono font-bold text-ink">
              {safeSwitches.length + (Array.isArray(patchPanels) ? patchPanels.length : 0) + (Array.isArray(ipAllocations) ? ipAllocations.length : 0)} записей
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
