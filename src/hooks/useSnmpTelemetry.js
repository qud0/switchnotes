import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { api } from '../api';

/**
 * Manages cached hydration, manual/auto SNMP polling, race protection,
 * and rolling per-port traffic history for a selected switch.
 */
export function useSnmpTelemetry({ switchData, canEdit }) {
  const [telemetry, setTelemetry] = useState(null);
  const [isPolling, setIsPolling] = useState(false);
  const [isAutoPoll, setIsAutoPoll] = useState(false);
  const [pollError, setPollError] = useState(null);
  const [trafficHistory, setTrafficHistory] = useState({});

  const activeSwitchIdRef = useRef(switchData?.id);
  activeSwitchIdRef.current = switchData?.id;

  const handlePollTelemetry = useCallback(async (targetSwitchId = activeSwitchIdRef.current) => {
    if (!targetSwitchId) return;
    setIsPolling(true);
    setPollError(null);
    try {
      const data = await api.pollSwitchTelemetry(targetSwitchId);
      if (activeSwitchIdRef.current !== targetSwitchId) return;
      setTelemetry(data);

      if (data?.ports) {
        const timeStr = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
        setTrafficHistory((prev) => {
          const next = { ...prev };
          data.ports.forEach((p) => {
            const history = next[p.number] ? [...next[p.number]] : [];
            history.push({
              time: timeStr,
              rxMbps: p.rxMbps || 0,
              txMbps: p.txMbps || 0,
              inErrors: p.inErrors || 0
            });
            if (history.length > 15) history.shift();
            next[p.number] = history;
          });
          return next;
        });
      }
    } catch (err) {
      if (activeSwitchIdRef.current === targetSwitchId) {
        setPollError(err.message);
      }
    } finally {
      if (activeSwitchIdRef.current === targetSwitchId) {
        setIsPolling(false);
      }
    }
  }, []);

  // Hydrate instantly from backend daemon cache (all roles), then live-poll if editor
  useEffect(() => {
    const reqSwitchId = switchData?.id;
    let cancelled = false;
    setTelemetry(null);
    setPollError(null);
    setTrafficHistory({});
    if (!reqSwitchId) return undefined;

    api.getSwitchTelemetry(reqSwitchId)
      .then((cachedData) => {
        if (cancelled || activeSwitchIdRef.current !== reqSwitchId) return;
        if (cachedData && cachedData.cached && cachedData.online !== null) {
          setTelemetry((prev) => prev || cachedData);
        }
      })
      .catch(() => {
        // Silent cache miss; live poll handles errors for editors
      });

    if (canEdit && switchData.snmpEnabled !== false && switchData.ip) {
      handlePollTelemetry(reqSwitchId);
    }

    return () => {
      cancelled = true;
    };
  }, [switchData?.id, canEdit, switchData?.snmpEnabled, switchData?.ip, handlePollTelemetry]);

  // Periodic live auto-poll interval
  useEffect(() => {
    let timer = null;
    if (isAutoPoll && switchData?.id) {
      handlePollTelemetry(switchData.id);
      timer = setInterval(() => {
        handlePollTelemetry(switchData.id);
      }, 5000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isAutoPoll, switchData?.id, handlePollTelemetry]);

  const portTelemetryMap = useMemo(() => {
    const map = {};
    if (telemetry?.ports) {
      telemetry.ports.forEach((p) => {
        map[p.number] = p;
      });
    }
    return map;
  }, [telemetry]);

  return {
    telemetry,
    isPolling,
    isAutoPoll,
    setIsAutoPoll,
    pollError,
    trafficHistory,
    portTelemetryMap,
    handlePollTelemetry
  };
}
