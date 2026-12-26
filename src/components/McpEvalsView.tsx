import React, { useEffect, useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { api } from '../lib/api';
import type { Diet, EvalResultReport, MetaInfo } from '../types';

interface Props {
  meta: MetaInfo | null;
}

export function McpEvalsView({ meta }: Props) {
  const [evalReport, setEvalReport] = useState<EvalResultReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Interactive POST /api/eval/token tester
  const [diet, setDiet] = useState<Diet>('jain');
  const [city, setCity] = useState('Mumbai');
  const [budget, setBudget] = useState('500');
  const [allergensRaw, setAllergensRaw] = useState('peanut, gluten');
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [tokenBusy, setTokenBusy] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getLatestEvals()
      .then((res) => setEvalReport(res.results))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const mcpUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/mcp` : 'http://localhost:3000/mcp';

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${issuedToken ?? '<YOUR_BEARER_TOKEN>'}`,
          },
        },
      },
    },
    null,
    2,
  );

  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleMintToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setTokenBusy(true);
    setTokenError(null);
    try {
      const allergens = allergensRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.createEvalToken({
        diet,
        allergens,
        city,
        budget: Math.max(50, Number(budget) || 500),
      });
      setIssuedToken(res.token);
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Failed to issue eval token');
    } finally {
      setTokenBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-5 lg:p-6 bg-[#F8F7F4] dark:bg-[#0C0F14]">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900 dark:text-slate-100">
            Remote MCP Server &amp; Evals
          </h1>
          <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
            Streamable HTTP transport authenticated with per-user Bearer tokens and shared deterministic guardrails.
          </p>
        </div>

        {/* MCP Connection + Interactive Eval Token Contract */}
        <div className="grid lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-slate-100">
                Streamable HTTP endpoint
              </h2>
              <button
                type="button"
                onClick={() => copy('url', mcpUrl)}
                className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white"
              >
                {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'url' ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>
            <p className="font-mono text-xs px-3 py-2 rounded-lg bg-stone-50 dark:bg-[#0C0F14] border border-stone-200 dark:border-slate-800 text-stone-800 dark:text-slate-200 break-all">
              {mcpUrl}
            </p>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-stone-700 dark:text-slate-300">
                Exposed MCP tools ({meta?.mcp_tools.length ?? 8})
              </p>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-stone-700 dark:text-slate-300">
                {(meta?.mcp_tools ?? [
                  'search_restaurants',
                  'get_menu',
                  'add_to_cart',
                  'view_cart',
                  'preview_order',
                  'place_order',
                  'track_order',
                  'cancel_order',
                ]).map((t) => (
                  <span
                    key={t}
                    className="px-2 py-1 rounded bg-stone-50 dark:bg-[#0C0F14] border border-stone-200 dark:border-slate-800 truncate"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-stone-700 dark:text-slate-300">
                  Claude Desktop / Inspector config
                </p>
                <button
                  type="button"
                  onClick={() => copy('cfg', claudeConfig)}
                  className="text-xs text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white"
                >
                  {copiedKey === 'cfg' ? 'Copied' : 'Copy JSON'}
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-stone-50 dark:bg-[#0C0F14] border border-stone-200 dark:border-slate-800 font-mono text-[11px] text-stone-700 dark:text-slate-300 whitespace-pre-wrap break-all">
                {claudeConfig}
              </pre>
            </div>
          </div>

          <form
            onSubmit={handleMintToken}
            className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] p-5 space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold text-stone-900 dark:text-slate-100">
                POST /api/eval/token
              </h2>
              <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                Creates a fresh isolated user profile and returns a Bearer token valid for /mcp and /api/*.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                  Diet
                </label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as Diet)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
                >
                  <option value="veg">veg</option>
                  <option value="jain">jain</option>
                  <option value="eggetarian">eggetarian</option>
                  <option value="nonveg">nonveg</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                  City
                </label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
                >
                  {['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                  Allergens (comma-separated)
                </label>
                <input
                  type="text"
                  value={allergensRaw}
                  onChange={(e) => setAllergensRaw(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                  Budget (INR)
                </label>
                <input
                  type="number"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
                />
              </div>
            </div>

            {tokenError && <p className="text-xs text-red-700 dark:text-red-400">{tokenError}</p>}

            <button
              type="submit"
              disabled={tokenBusy}
              className="py-2 px-4 text-xs font-medium rounded-lg bg-[#D9480F] hover:bg-[#c2410c] text-white transition-colors disabled:opacity-50"
            >
              {tokenBusy ? 'Issuing token...' : 'Issue isolated eval token'}
            </button>

            {issuedToken && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-stone-600 dark:text-slate-400">
                  <span>Issued token</span>
                  <button
                    type="button"
                    onClick={() => copy('tok', issuedToken)}
                    className="text-stone-900 dark:text-slate-100 hover:underline"
                  >
                    {copiedKey === 'tok' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="p-2.5 rounded-lg bg-stone-50 dark:bg-[#0C0F14] border border-stone-200 dark:border-slate-800 font-mono text-[11px] text-emerald-700 dark:text-emerald-400 break-all">
                  {JSON.stringify({ token: issuedToken }, null, 2)}
                </pre>
              </div>
            )}
          </form>
        </div>

        {/* Eval Suite Results */}
        <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-stone-900 dark:text-slate-100">
                Automated evaluation report
              </h2>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                {evalReport
                  ? `${evalReport.unique_intents ?? evalReport.total_intents} distinct intents${
                      evalReport.dataset_intents !== undefined && evalReport.guardrail_scenarios !== undefined
                        ? ` (${evalReport.dataset_intents} dataset + ${evalReport.guardrail_scenarios} guardrail)`
                        : ''
                    } · ${evalReport.mode} · ${new Date(evalReport.generated_at).toLocaleString()}`
                  : 'Run npm run eval to generate evals/results.json'}
              </p>
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-stone-500 py-6">Loading evaluation report...</p>
          ) : !evalReport ? (
            <p className="text-xs text-stone-500 py-6">
              No evaluation results found yet. Run <span className="font-mono">npm run eval</span> in the project root.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 border-y border-stone-200 dark:border-slate-800 py-4">
                <div>
                  <p className="text-xs text-stone-500 dark:text-slate-400">Task success</p>
                  <p className="text-xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {evalReport.task_success_pct.toFixed(1)}%
                  </p>
                </div>
                <div>
                  <p className="text-xs text-stone-500 dark:text-slate-400">Violations</p>
                  <p
                    className={`text-xl font-semibold font-mono tabular-nums mt-0.5 ${
                      evalReport.constraint_violations === 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {evalReport.constraint_violations}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-stone-500 dark:text-slate-400">Avg tool calls</p>
                  <p className="text-xl font-semibold font-mono tabular-nums text-stone-900 dark:text-slate-100 mt-0.5">
                    {evalReport.avg_tool_calls.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-stone-500 dark:text-slate-400">Avg latency</p>
                  <p className="text-xl font-semibold font-mono tabular-nums text-stone-900 dark:text-slate-100 mt-0.5">
                    {Math.round(evalReport.avg_latency_ms)} ms
                  </p>
                </div>
                <div>
                  <p className="text-xs text-stone-500 dark:text-slate-400">Est. cost / task</p>
                  <p className="text-xl font-semibold font-mono tabular-nums text-stone-900 dark:text-slate-100 mt-0.5">
                    ${evalReport.estimated_cost_usd_per_task.toFixed(4)}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-slate-800 text-stone-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-medium">ID</th>
                      <th className="py-2 pr-3 font-medium">Category</th>
                      <th className="py-2 pr-3 font-medium">Profile</th>
                      <th className="py-2 pr-3 font-medium">Intent</th>
                      <th className="py-2 pr-3 font-medium">Result</th>
                      <th className="py-2 pr-3 text-right font-medium">Tools</th>
                      <th className="py-2 text-right font-medium">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-slate-800">
                    {evalReport.intents.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pr-3 font-mono tabular-nums text-stone-500">
                          {item.id}
                        </td>
                        <td className="py-2 pr-3 text-stone-700 dark:text-slate-300 whitespace-nowrap">
                          {item.category}
                        </td>
                        <td className="py-2 pr-3 text-stone-500 dark:text-slate-400 whitespace-nowrap">
                          {item.diet} · {item.city}
                          {item.allergens.length > 0 ? ` · no ${item.allergens.join(',')}` : ''}
                        </td>
                        <td className="py-2 pr-3 text-stone-800 dark:text-slate-200 max-w-xs truncate" title={item.text}>
                          {item.text}
                        </td>
                        <td
                          className={`py-2 pr-3 font-medium whitespace-nowrap ${
                            item.passed
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {item.passed ? 'Pass' : `Fail (${item.violations.join(', ')})`}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums text-stone-600 dark:text-slate-300">
                          {item.tool_calls}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums text-stone-500 dark:text-slate-400 whitespace-nowrap">
                          {item.latency_ms} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
