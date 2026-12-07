import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Save, Scale, Trash2 } from 'lucide-react';
import type { CustomProxyRule, ProxyPriorityStep, ProxyRule, TeacherCategory } from '@schoolflow/shared';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../components/ui/ToastProvider';

export function ProxyRulesPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const { data: rule, isLoading } = useQuery({
    queryKey: ['proxy-rules'],
    queryFn: () => apiRequest<ProxyRule>('/proxies/rules'),
  });
  const { data: categories = [] } = useQuery({
    queryKey: ['teacher-categories'],
    queryFn: () => apiRequest<TeacherCategory[]>('/teachers/categories'),
  });

  const [form, setForm] = useState<Omit<ProxyRule, 'id' | 'school_id' | 'academic_year_id'> | null>(null);
  const [newRule, setNewRule] = useState<Omit<CustomProxyRule, 'id'>>({
    name: '',
    description: '',
    enabled: true,
    condition_type: 'category_code',
    condition_value: '',
    action: 'boost_score',
    score_delta: 200,
  });

  useEffect(() => {
    if (rule) {
      setForm({
        max_proxy_per_day: rule.max_proxy_per_day,
        max_consecutive_proxy: rule.max_consecutive_proxy,
        max_total_periods_per_day: rule.max_total_periods_per_day,
        prefer_same_subject: rule.prefer_same_subject,
        prefer_same_class: rule.prefer_same_class,
        allow_manual_override: rule.allow_manual_override,
        require_principal_approval: rule.require_principal_approval,
        priority_order: rule.priority_order,
        category_priorities: rule.category_priorities ?? [],
        custom_rules: rule.custom_rules ?? [],
      });
    }
  }, [rule]);

  const saveMut = useMutation({
    mutationFn: () => apiRequest('/proxies/rules', { method: 'PUT', body: JSON.stringify(form) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['proxy-rules'] });
      pushToast({ title: 'Proxy rules updated', type: 'success' });
    },
    onError: (err) => pushToast({ title: 'Error', message: err.message, type: 'error' }),
  });

  if (isLoading || !form) return <div className="p-6 text-sm text-slate-500">Loading proxy rules...</div>;

  const moveStep = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= form.priority_order.length) return;
    const copy = [...form.priority_order];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setForm({ ...form, priority_order: copy });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#EFF6FF] p-2.5 text-[#2563EB]">
            <Scale className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Dynamic Proxy Rules Configuration</h1>
            <p className="text-sm text-slate-500">Reorder recommendation priorities, workload caps, and approval constraints</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => saveMut.mutate()}
          disabled={saveMut.isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
        >
          <Save className="h-4 w-4" /> Save Proxy Rules
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Workload & Governance Constraints</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="pr-mpd" className="block text-xs font-medium text-slate-600">Max Proxy / Day</label>
              <input id="pr-mpd" type="number" min={0} max={12} value={form.max_proxy_per_day} onChange={(e) => setForm({ ...form, max_proxy_per_day: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="pr-mc" className="block text-xs font-medium text-slate-600">Max Consecutive Proxy</label>
              <input id="pr-mc" type="number" min={1} max={8} value={form.max_consecutive_proxy} onChange={(e) => setForm({ ...form, max_consecutive_proxy: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="pr-mt" className="block text-xs font-medium text-slate-600">Max Total Periods / Day</label>
              <input id="pr-mt" type="number" min={1} max={16} value={form.max_total_periods_per_day} onChange={(e) => setForm({ ...form, max_total_periods_per_day: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            {[
              { key: 'prefer_same_subject', label: 'Boost same-subject qualified teachers' },
              { key: 'prefer_same_class', label: 'Boost teachers familiar with the same class' },
              { key: 'allow_manual_override', label: 'Allow manual override when needed' },
              { key: 'require_principal_approval', label: 'Require Principal approval before finalizing' },
            ].map((item) => (
              <label key={item.key} className="flex items-center gap-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(form[item.key as keyof typeof form])}
                  onChange={(e) => setForm({ ...form, [item.key]: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                {item.label}
              </label>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Recommendation Priority Order</h2>
          <p className="text-xs text-slate-500">Reorder or toggle tiers used by the global proxy allocator.</p>
          <div className="space-y-2">
            {form.priority_order.map((step: ProxyPriorityStep, idx: number) => (
              <div key={step.key} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#EFF6FF] text-xs font-bold text-[#2563EB]">
                    {idx + 1}
                  </span>
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={step.enabled}
                      onChange={(e) => {
                        const copy = [...form.priority_order];
                        copy[idx] = { ...step, enabled: e.target.checked };
                        setForm({ ...form, priority_order: copy });
                      }}
                    />
                    {step.label}
                  </label>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => moveStep(idx, -1)} aria-label="Move up" className="rounded p-1 text-slate-500 hover:bg-white">
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => moveStep(idx, 1)} aria-label="Move down" className="rounded p-1 text-slate-500 hover:bg-white">
                    <ArrowDown className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Custom Principal Proxy Rules Builder */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Additional Custom Proxy Rules (Principal-Defined)</h2>
          <p className="text-xs text-slate-500">
            Add custom school-specific rules (e.g., boost Senior teachers, exclude Class Teachers in Period 1, or require subject match for High School) and click Save Proxy Rules above.
          </p>
        </div>

        {(form.custom_rules ?? []).length > 0 && (
          <div className="space-y-2">
            {(form.custom_rules ?? []).map((cr, idx) => (
              <div key={cr.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-xs">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={cr.enabled}
                    onChange={(e) => {
                      const next = [...(form.custom_rules ?? [])];
                      next[idx] = { ...cr, enabled: e.target.checked };
                      setForm({ ...form, custom_rules: next });
                    }}
                  />
                  <div>
                    <div className="font-bold text-slate-900">{cr.name}</div>
                    <div className="text-slate-600">
                      When <span className="font-semibold">{cr.condition_type.replace(/_/g, ' ')}</span>
                      {cr.condition_value ? ` = "${cr.condition_value}"` : ''} →{' '}
                      <span className="font-semibold text-[#2563EB]">
                        {cr.action.replace(/_/g, ' ')}
                        {(cr.action === 'boost_score' || cr.action === 'penalize_score') ? ` (${cr.score_delta})` : ''}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      custom_rules: (form.custom_rules ?? []).filter((x) => x.id !== cr.id),
                    })
                  }
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label htmlFor="cr-name" className="block text-xs font-medium text-slate-700">Rule Name</label>
            <input
              id="cr-name"
              placeholder="e.g. Protect Period 1"
              value={newRule.name}
              onChange={(e) => setNewRule({ ...newRule, name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="cr-cond" className="block text-xs font-medium text-slate-700">Condition</label>
            <select
              id="cr-cond"
              value={newRule.condition_type}
              onChange={(e) => setNewRule({ ...newRule, condition_type: e.target.value as CustomProxyRule['condition_type'] })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="category_code">Teacher Category Code</option>
              <option value="designation_contains">Designation Contains Text</option>
              <option value="period_number">Affected Period Number</option>
              <option value="class_level_group">Class Level Group</option>
              <option value="max_daily_load_lte">Daily Load &lt;= N Periods</option>
              <option value="subject_match">Subject Qualified</option>
              <option value="same_class">Teaches Same Class</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="cr-val" className="block text-xs font-medium text-slate-700">Value</label>
            {newRule.condition_type === 'category_code' ? (
              <select
                id="cr-val"
                value={newRule.condition_value}
                onChange={(e) => setNewRule({ ...newRule, condition_value: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="">Select...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.code}>{c.name} ({c.code})</option>
                ))}
              </select>
            ) : (
              <input
                id="cr-val"
                placeholder="e.g. 1 or Senior"
                value={newRule.condition_value}
                onChange={(e) => setNewRule({ ...newRule, condition_value: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
            )}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="cr-act" className="block text-xs font-medium text-slate-700">Action</label>
            <select
              id="cr-act"
              value={newRule.action}
              onChange={(e) => setNewRule({ ...newRule, action: e.target.value as CustomProxyRule['action'] })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="boost_score">Boost Priority Score</option>
              <option value="penalize_score">Penalize Priority Score</option>
              <option value="exclude">Exclude Candidate</option>
              <option value="require_same_subject">Require Same Subject</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex items-end gap-2">
            {(newRule.action === 'boost_score' || newRule.action === 'penalize_score') && (
              <div className="w-20">
                <label htmlFor="cr-pts" className="block text-xs font-medium text-slate-700">Points</label>
                <input
                  id="cr-pts"
                  type="number"
                  value={newRule.score_delta}
                  onChange={(e) => setNewRule({ ...newRule, score_delta: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                if (!newRule.name.trim()) return;
                const ruleToAdd: CustomProxyRule = {
                  id: `cr-${Date.now()}`,
                  ...newRule,
                };
                setForm({ ...form, custom_rules: [...(form.custom_rules ?? []), ruleToAdd] });
                setNewRule({ ...newRule, name: '', condition_value: '' });
              }}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
