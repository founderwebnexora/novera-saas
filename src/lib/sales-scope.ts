type Lead = {
  id: string;
  owner_id?: string;
  originator?: string;
  stage?: string;
  closed_by?: string;
  follow_up?: string;
};
type Project = { lead_id?: string; manager_id?: string };
export type Scope = 'team' | 'created' | 'assigned';
export function salesScope(leads: Lead[], projects: Project[], user: string, scope: Scope) {
  const relevant = leads.filter(
    (l) => scope === 'team' || (scope === 'created' ? l.originator === user : l.owner_id === user),
  );
  const linked = new Set(relevant.map((l) => l.id));
  return {
    leads: relevant,
    projects: projects.filter(
      (p) =>
        scope === 'team' ||
        (p.lead_id && linked.has(p.lead_id)) ||
        (scope === 'assigned' && p.manager_id === user),
    ),
  };
}
export function closer(lead: Lead, stage: string, actor: string) {
  return stage === 'Won' ? (lead.stage === 'Won' ? (lead.closed_by ?? null) : actor) : null;
}
