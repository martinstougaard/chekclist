import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import * as api from './api';
import { supabase } from './supabase';
import { useAuth } from './auth';
import {
  ENVS,
  buildTree,
  indexAssignments,
  indexProgress,
  openAssigned,
  withSiteTasks,
} from './progress';

const MyTasksContext = createContext({ loading: true, groups: [], personal: [], personalComments: [], count: 0, countBySite: {} });

/**
 * Henter den indloggede brugers tildelte opgaver og beregner, hvilke der stadig er åbne.
 * Bruges af menuens tæller, forsiden og siden "Mine opgaver".
 * Der hentes kun data for de sites, hvor brugeren har fået tildelt noget.
 */
export function MyTasksProvider({ children }) {
  const { user: authUser } = useAuth();
  const userId = authUser?.id;
  const { pathname } = useLocation();
  const [state, setState] = useState({ loading: true, groups: [], personal: [], personalComments: [] });
  const timer = useRef(null);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const [mine, personal, personalComments] = await Promise.all([
        api.loadAssignmentsForUser(userId),
        api.loadPersonalTasks(),
        api.loadPersonalTaskComments(),
      ]);
      const siteIds = [...new Set(mine.map((a) => a.site_id))];
      if (siteIds.length === 0) {
        setState({ loading: false, groups: [], personal, personalComments });
        return;
      }
      const [sites, structure, extra] = await Promise.all([
        api.loadSites(),
        api.loadStructure(),
        api.loadForSites(siteIds),
      ]);
      const tree = buildTree(structure);
      const groups = [];
      for (const site of sites.filter((s) => siteIds.includes(s.id))) {
        const siteTree = withSiteTasks(tree, extra.siteTasks.filter((t) => t.site_id === site.id));
        const index = indexProgress(extra.progress.filter((r) => r.site_id === site.id));
        const assignments = indexAssignments(mine.filter((a) => a.site_id === site.id));
        const envs = [];
        for (const env of ENVS) {
          const items = openAssigned(siteTree, env, index, assignments, userId);
          if (items.length) envs.push({ env, items });
        }
        if (envs.length) groups.push({ site, envs, count: envs.reduce((n, e) => n + e.items.length, 0) });
      }
      groups.sort((a, b) => (a.site.deadline || '9999').localeCompare(b.site.deadline || '9999'));
      setState({ loading: false, groups, personal, personalComments });
    } catch (e) {
      console.error(e);
      setState((cur) => ({ ...cur, loading: false }));
    }
  }, [userId]);

  // Hent igen ved sideskift, når fanen bliver synlig, og når en kollega ændrer noget
  useEffect(() => {
    load();
  }, [load, pathname]);

  useEffect(() => {
    if (!userId) return undefined;
    const refresh = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(load, 600);
    };
    const channel = supabase
      .channel(`mytasks-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'site_assignments' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'site_progress' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'personal_tasks' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'personal_task_comments' }, refresh)
      .subscribe();
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [userId, load]);

  const value = useMemo(() => {
    const countBySite = {};
    let count = state.personal.filter((t) => t.owner_id === userId && !t.done).length; // egne opgaver tæller med
    for (const g of state.groups) {
      countBySite[g.site.id] = g.count;
      count += g.count;
    }
    return { ...state, count, countBySite, reload: load };
  }, [state, load, userId]);

  return <MyTasksContext.Provider value={value}>{children}</MyTasksContext.Provider>;
}

export const useMyTasks = () => useContext(MyTasksContext);
