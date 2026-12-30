import { useCallback, useEffect, useState } from 'react';
import { CONFIG } from '../config';
import { getEntryYear, getRealTodayISO, isValidISODate } from '../utils/date';

function readStoredSimulatedDate(): string | null {
  try {
    const stored = localStorage.getItem(CONFIG.SIMULATED_DATE_STORAGE_KEY);
    if (stored && isValidISODate(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function useSimulatedDate() {
  const [simulatedDate, setSimulatedDateState] = useState<string | null>(readStoredSimulatedDate);
  const [realToday, setRealToday] = useState<string>(getRealTodayISO);

  // Refresh real date if user keeps the app open across midnight
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setRealToday(getRealTodayISO());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const setSimulatedDate = useCallback((dateISO: string | null) => {
    if (dateISO && isValidISODate(dateISO)) {
      setSimulatedDateState(dateISO);
      try {
        localStorage.setItem(CONFIG.SIMULATED_DATE_STORAGE_KEY, dateISO);
      } catch {
        // Ignore storage errors
      }
      return;
    }
    setSimulatedDateState(null);
    try {
      localStorage.removeItem(CONFIG.SIMULATED_DATE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const todayISO = simulatedDate ?? realToday;
  const currentYear = getEntryYear(todayISO);

  return {
    todayISO,
    currentYear,
    simulatedDate,
    isSimulated: simulatedDate !== null,
    setSimulatedDate,
    resetSimulatedDate: () => setSimulatedDate(null),
  };
}
