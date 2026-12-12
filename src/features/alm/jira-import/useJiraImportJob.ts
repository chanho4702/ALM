import { useCallback, useEffect, useRef, useState } from "react";
import { jiraImport } from "../store/jiraImport";
import type { JiraImportJob } from "../store/model/jiraImport";
import { isActive } from "./steps";

const POLL_MS = 2_500;
/** 실패하면 간격을 늘린다(2.5 → 5 → … → 40초) — 한 번 실패로 폴링이 영영 멈추지 않게 */
const MAX_BACKOFF_STEPS = 4;

/**
 * 이관 작업 하나를 읽고, 서버가 일하는 동안만 다시 묻는다. 화면을 떠나거나 탭이 가려지면 멈추고,
 * 돌아오면 바로 한 번 묻는다.
 */
export function useJiraImportJob(jobId: string) {
  const [job, setJob] = useState<JiraImportJob | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [failures, setFailures] = useState(0);
  /** 늦게 온 옛 응답이 방금 누른 동작의 응답을 덮지 않게 */
  const generation = useRef(0);

  const apply = useCallback((next: JiraImportJob) => {
    generation.current += 1;
    setJob(next);
    setError(null);
    setFailures(0);
  }, []);

  const reload = useCallback(async () => {
    const mine = ++generation.current;
    try {
      const next = await jiraImport.getJob(jobId);
      if (mine !== generation.current) return;
      setJob(next);
      setError(null);
      setFailures(0);
    } catch (e) {
      if (mine !== generation.current) return;
      setError(e);
      setFailures((n) => n + 1);
    }
  }, [jobId]);

  useEffect(() => {
    setJob(null);
    setError(null);
    void reload();
    return () => {
      generation.current += 1;
    };
  }, [reload]);

  const active = job !== null && isActive(job.status);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      timer = document.hidden ? null : setTimeout(() => void reload(), POLL_MS * 2 ** Math.min(failures, MAX_BACKOFF_STEPS));
    };
    const onVisibility = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (!document.hidden) void reload();
    };
    arm();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // job이 새로 오거나 실패 수가 바뀔 때마다 다음 한 번을 건다 — 요청이 겹치지 않는다
  }, [active, job, failures, reload]);

  return { job, error, apply, reload };
}
