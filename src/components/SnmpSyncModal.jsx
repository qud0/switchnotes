import React, { useEffect, useState, useMemo } from 'react';
import { X, RefreshCw, Check, AlertTriangle, Server, Layers, ArrowRight } from 'lucide-react';
import { api } from '../api';

export function SnmpSyncModal({ isOpen, switchData, onClose, onApplied, theme = 'dark' }) {
  const isLight = theme === 'light';
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(null);
  const [selectedVlanIds, setSelectedVlanIds] = useState(new Set());
  const [selectedPortNums, setSelectedPortNums] = useState(new Set());
  const [onlyChangedPorts, setOnlyChangedPorts] = useState(true);

  const runPreview = async () => {
    if (!switchData?.id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.previewSnmpSync(switchData.id);
      setPreview(data);
      const nextVlans = new Set(
        (data.vlans || []).filter(v => !v.exists || v.changed).map(v => v.id)
      );
      const nextPorts = new Set(
        (data.ports || []).filter(p => p.hasChanges).map(p => p.number)
      );
      setSelectedVlanIds(nextVlans);
      setSelectedPortNums(nextPorts);
    } catch (err) {
      setError(err.message);
      setPreview(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && switchData?.id) {
      runPreview();
    }
    if (!isOpen) {
      setPreview(null);
      setError(null);
    }
  }, [isOpen, switchData?.id]);

  const visiblePorts = useMemo(() => {
    const list = preview?.ports || [];
    return onlyChangedPorts ? list.filter(p => p.hasChanges) : list;
  }, [preview, onlyChangedPorts]);

  if (!isOpen) return null;

  const toggleVlan = (id) => {
    setSelectedVlanIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const togglePort = (num) => {
    setSelectedPortNums(prev => {
      const next = new Set(prev);
      if (next.has(num)) next.delete(num);
      else next.add(num);
      return next;
    });
  };

  const handleSelectAllChangedPorts = () => {
    const changed = (preview?.ports || []).filter(p => p.hasChanges).map(p => p.number);
    setSelectedPortNums(prev => (prev.size === changed.length ? new Set() : new Set(changed)));
  };

  const handleApply = async () => {
    if (!preview) return;
    setApplying(true);
    setError(null);
    try {
      const vlansData = (preview.vlans || []).filter(v => selectedVlanIds.has(v.id));
      const portsData = (preview.ports || [])
        .filter(p => selectedPortNums.has(p.number))
        .map(p => ({
          number: p.number,
          ...p.discovered
        }));

      const res = await api.applySnmpSync(switchData.id, {
        vlanIds: Array.from(selectedVlanIds),
        portNumbers: Array.from(selectedPortNums),
        vlansData,
        portsData
      });
      onApplied?.(res);
      onClose?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setApplying(false);
    }
  };

  const totalSelected = selectedVlanIds.size + selectedPortNums.size;

  const formatTagged = (arr) => (arr && arr.length > 0 ? arr.join(', ') : '—');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 dark:bg-black/70">
      <div
        className={`w-full max-w-4xl max-h-[88vh] flex flex-col rounded-md border ${
          isLight
            ? 'bg-white border-slate-300 text-slate-900'
            : 'bg-[#181c23] border-slate-700 text-slate-100'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-4 py-3 border-b ${
            isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-700/80 bg-[#14171d]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Server className="w-4 h-4 text-slate-500 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold truncate">
                Синхронизация VLAN и портов по SNMP — {switchData?.name}
              </h2>
              <p className={`text-xs font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                {switchData?.ip || 'IP не задан'} · Q-BRIDGE-MIB / IF-MIB
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={runPreview}
              disabled={loading || applying}
              className={`h-8 px-2.5 rounded-sm border text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                isLight
                  ? 'bg-white border-slate-300 hover:bg-slate-100 text-slate-700'
                  : 'bg-slate-800 border-slate-600 hover:bg-slate-700 text-slate-200'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Повторить опрос</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`h-8 w-8 rounded-sm flex items-center justify-center cursor-pointer ${
                isLight ? 'hover:bg-slate-200 text-slate-600' : 'hover:bg-slate-800 text-slate-400'
              }`}
              title="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {loading && (
            <div className="py-12 text-center text-slate-400">
              <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2" />
              Опрос коммутатора по SNMP (IF-MIB и Q-BRIDGE-MIB)...
            </div>
          )}

          {!loading && error && (
            <div
              className={`p-3 rounded-sm border flex items-start gap-2 ${
                isLight
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-red-950/40 border-red-800/60 text-red-300'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {!loading && preview && (
            <>
              {/* Poll Status Summary */}
              <div
                className={`p-3 rounded-sm border flex flex-wrap items-center justify-between gap-2 ${
                  preview.online
                    ? (isLight ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-emerald-950/30 border-emerald-800/60 text-emerald-200')
                    : (isLight ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-amber-950/30 border-amber-800/60 text-amber-200')
                }`}
              >
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    {preview.online
                      ? (preview.source === 'simulation' ? 'Симуляция (режим в параметрах свитча)' : `Онлайн · ${preview.sysName}`)
                      : (preview.error || 'Коммутатор не ответил на SNMP')}
                  </div>
                  {preview.sysDescr && (
                    <div className="text-[11px] opacity-80 font-mono truncate max-w-2xl">
                      {preview.sysDescr}
                    </div>
                  )}
                </div>
                {preview.uptime && (
                  <div className="font-mono text-[11px] opacity-80">Uptime: {preview.uptime}</div>
                )}
              </div>

              {preview.identity?.nameDrift && (
                <div
                  className={`p-2.5 rounded-sm border flex items-start gap-2 ${
                    isLight
                      ? 'bg-sky-50 border-sky-200 text-sky-900'
                      : 'bg-sky-950/30 border-sky-800/60 text-sky-200'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-500" />
                  <div className="space-y-0.5">
                    <div>
                      Имя отличается: в базе <span className="font-mono font-semibold">{preview.identity.storedName}</span>, на устройстве (sysName) <span className="font-mono font-semibold">{preview.identity.sysName}</span>.
                    </div>
                    {preview.identity.modelHint && (
                      <div className="text-[11px] opacity-80 font-mono">
                        sysDescr: {preview.identity.modelHint}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(preview.warnings || []).map((w, idx) => (
                <div
                  key={idx}
                  className={`p-2.5 rounded-sm border flex items-start gap-2 ${
                    isLight
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-amber-950/30 border-amber-800/60 text-amber-300'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}

              {/* Discovered VLANs */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-slate-400" />
                    <span>Найденные VLAN ({preview.vlans?.length || 0})</span>
                  </h3>
                  <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>
                    новых: {preview.summary?.newVlans || 0}, изменённых: {preview.summary?.changedVlans || 0}
                  </span>
                </div>
                {(preview.vlans || []).length === 0 ? (
                  <div className={`p-3 rounded-sm border text-center ${isLight ? 'border-slate-200 text-slate-500' : 'border-slate-700/80 text-slate-400'}`}>
                    VLAN не обнаружены
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {preview.vlans.map(v => {
                      const checked = selectedVlanIds.has(v.id);
                      return (
                        <label
                          key={v.id}
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-sm border font-mono cursor-pointer select-none ${
                            checked
                              ? (isLight ? 'bg-blue-50 border-blue-400 text-blue-900' : 'bg-blue-950/50 border-blue-500/70 text-blue-200')
                              : (isLight ? 'bg-slate-50 border-slate-300 text-slate-700' : 'bg-slate-900 border-slate-700 text-slate-300')
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleVlan(v.id)}
                            className="accent-blue-600"
                          />
                          <span className="font-bold">{v.id}</span>
                          <span className="font-sans">{v.name}</span>
                          {!v.exists && (
                            <span className="text-[10px] px-1 rounded-xs bg-emerald-600 text-white font-sans">новый</span>
                          )}
                          {v.exists && v.changed && (
                            <span className="text-[10px] px-1 rounded-xs bg-amber-600 text-white font-sans">имя</span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Port Diff Table */}
              <section className="space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="font-semibold">
                    Порты (изменено: {preview.summary?.changedPorts || 0} из {preview.summary?.totalPorts || 0})
                  </h3>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={onlyChangedPorts}
                        onChange={(e) => setOnlyChangedPorts(e.target.checked)}
                        className="accent-blue-600"
                      />
                      <span>Только изменённые</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleSelectAllChangedPorts}
                      className={`text-[11px] underline cursor-pointer ${isLight ? 'text-blue-700' : 'text-blue-400'}`}
                    >
                      Выбрать / снять все изменённые
                    </button>
                  </div>
                </div>

                <div className={`border rounded-sm overflow-x-auto ${isLight ? 'border-slate-300' : 'border-slate-700'}`}>
                  <table className="w-full text-left border-collapse">
                    <thead className={isLight ? 'bg-slate-100 text-slate-600' : 'bg-[#14171d] text-slate-400'}>
                      <tr>
                        <th className="p-2 w-8"></th>
                        <th className="p-2 font-medium">Порт</th>
                        <th className="p-2 font-medium">Линк / Скор.</th>
                        <th className="p-2 font-medium">PVID</th>
                        <th className="p-2 font-medium">Tagged VLAN</th>
                        <th className="p-2 font-medium">Режим</th>
                        <th className="p-2 font-medium">Описание</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                      {visiblePorts.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-4 text-center text-slate-400">
                            {onlyChangedPorts ? 'Отличий от текущей карточки не найдено' : 'Нет портов'}
                          </td>
                        </tr>
                      ) : (
                        visiblePorts.map(p => {
                          const checked = selectedPortNums.has(p.number);
                          const diffCell = (curVal, nextVal, changed) => (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <span className={changed ? 'opacity-60 line-through' : ''}>{curVal}</span>
                              {changed && (
                                <>
                                  <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span className={isLight ? 'font-bold text-blue-700' : 'font-bold text-blue-400'}>
                                    {nextVal}
                                  </span>
                                </>
                              )}
                            </span>
                          );
                          return (
                            <tr
                              key={p.number}
                              className={`${
                                p.hasChanges
                                  ? (isLight ? 'bg-blue-50/40' : 'bg-blue-950/15')
                                  : ''
                              }`}
                            >
                              <td className="p-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePort(p.number)}
                                  className="accent-blue-600 cursor-pointer"
                                />
                              </td>
                              <td className="p-2 font-mono font-semibold whitespace-nowrap">
                                {p.number}
                                <span className="ml-1 font-normal opacity-60">{p.discovered?.name}</span>
                              </td>
                              <td className="p-2 font-mono whitespace-nowrap">
                                <span
                                  className={`inline-block w-2 h-2 rounded-full mr-1.5 ${
                                    p.discovered?.operStatus === 'up'
                                      ? 'bg-emerald-500'
                                      : p.discovered?.operStatus === 'down'
                                      ? 'bg-slate-500'
                                      : 'bg-slate-400/50'
                                  }`}
                                />
                                {p.discovered?.operStatus === 'up' ? 'UP' : p.discovered?.operStatus === 'down' ? 'DOWN' : '—'}
                                {p.discovered?.speed ? ` / ${p.discovered.speed}` : ''}
                              </td>
                              <td className="p-2 whitespace-nowrap">
                                {diffCell(p.current.pvid, p.discovered.pvid, p.changedFields.includes('pvid'))}
                              </td>
                              <td className="p-2">
                                {diffCell(
                                  formatTagged(p.current.taggedVlans),
                                  formatTagged(p.discovered.taggedVlans),
                                  p.changedFields.includes('taggedVlans')
                                )}
                              </td>
                              <td className="p-2 whitespace-nowrap">
                                {diffCell(p.current.mode, p.discovered.mode, p.changedFields.includes('mode'))}
                              </td>
                              <td className="p-2 max-w-[200px] truncate">
                                {diffCell(
                                  p.current.description || '—',
                                  p.discovered.description || '—',
                                  p.changedFields.includes('description')
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div
          className={`flex items-center justify-between px-4 py-3 border-t ${
            isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-700/80 bg-[#14171d]'
          }`}
        >
          <span className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
            Выбрано: VLAN {selectedVlanIds.size}, портов {selectedPortNums.size}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`h-8 px-3 rounded-sm border text-xs font-medium cursor-pointer ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                  : 'bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700'
              }`}
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={applying || loading || totalSelected === 0}
              className="h-8 px-3 rounded-sm bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{applying ? 'Сохранение...' : 'Применить выбранное'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
