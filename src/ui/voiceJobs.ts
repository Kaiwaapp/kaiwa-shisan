import { useEffect, useState } from 'react';
import { runVoiceQueue, voiceSchedule, voiceScheduleEvent } from '../core/voiceQueue';
import type { VoiceJob } from '../core/voiceTypes';
import { useStore } from './hooks';

export function useVoiceJobs() {
  const store = useStore();
  const [jobs, setJobs] = useState<VoiceJob[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    let revision = 0;
    const update = () => {
      const current = ++revision;
      void store.listVoiceJobs().then((items) => {
        if (!active || current !== revision) return;
        setJobs(items.sort((a, b) => a.addedAt - b.addedAt));
        setError(false);
      }, () => { if (active && current === revision) setError(true); });
    };
    const unsubscribe = store.subscribe(update);
    update();
    return () => { active = false; unsubscribe(); };
  }, [store]);
  return { jobs, error };
}

export function useVoiceScheduler(loaded: boolean) {
  const store = useStore();
  useEffect(() => {
    if (!loaded) return;
    const check = () => {
      if (!document.hidden && voiceSchedule().enabled) void runVoiceQueue(store, true).catch(() => {});
    };
    const interval = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener(voiceScheduleEvent, check);
    check();
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener(voiceScheduleEvent, check);
    };
  }, [loaded, store]);
}
