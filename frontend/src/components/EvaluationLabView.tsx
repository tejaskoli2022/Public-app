import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Database, FlaskConical, ShieldCheck } from 'lucide-react';
import { api, type AuthContext } from '../api';
import type { EvaluationReport, TestMatrixReport } from '../types';

interface EvaluationLabViewProps {
  auth: AuthContext;
}

export const EvaluationLabView: React.FC<EvaluationLabViewProps> = ({ auth }) => {
  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [testMatrix, setTestMatrix] = useState<TestMatrixReport | null>(null);
  const [sweepMode, setSweepMode] = useState<'validation' | 'test'>('test');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.getEvaluationReport(auth), api.getTestMatrix(auth)])
      .then(([rep, tm]) => {
        setReport(rep);
        setTestMatrix(tm);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load evaluation artifacts.'));
  }, []);

  if (error) {
    return <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-sm text-rose-800">{error}</div>;
  }

  if (!report) {
    return <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">Loading ML evaluation artifacts...</div>;
  }

  const activeSweep = sweepMode === 'validation' ? report.validation_threshold_sweep : report.test_threshold_sweep;
  const cm = report.selected_model_confusion_matrix;
  const cmMax = Math.max(1, ...cm.matrix.flat());

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-700 mb-1">
              <FlaskConical className="w-4 h-4" />
              Chapter 3 Measured Evaluation & Verification Evidence
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              Model Benchmark, Threshold Calibration & Appendix F Test Matrix
            </h2>
            <p className="text-sm text-slate-600 mt-1 max-w-3xl">
              {report.dataset_summary.provenance_note} All splits ({report.dataset_summary.split_ratio}) use fixed seed{' '}
              <code className="bg-slate-100 px-1 rounded">{report.random_seed}</code> with TF-IDF fitted strictly on training text.
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 text-xs space-y-1">
            <div>
              Selected Model: <strong className="text-slate-900">{report.selected_model.name}</strong>
            </div>
            <div>
              Selected Threshold: <strong className="mono-num text-teal-700">τ = {report.selected_model.selected_threshold}</strong>
            </div>
            <div className="text-slate-500">
              Held-Out Coverage: <strong className="mono-num">{(report.selected_model.selected_test_operating_point.coverage * 100).toFixed(2)}%</strong> · Selective Risk:{' '}
              <strong className="mono-num">
                {report.selected_model.selected_test_operating_point.selective_risk != null
                  ? `${(report.selected_model.selected_test_operating_point.selective_risk * 100).toFixed(2)}%`
                  : 'N/A'}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Dataset Card Summary */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex items-center gap-2 mb-3">
          <Database className="w-4 h-4 text-[#0F2942]" />
          <h3 className="font-semibold text-slate-900 text-sm">
            Dataset Distribution ({report.dataset_summary.total_records} Deduplicated Records: {report.dataset_summary.train_count} Train / {report.dataset_summary.validation_count} Val / {report.dataset_summary.test_count} Test)
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {Object.entries(report.dataset_summary.class_distribution).map(([dept, count]) => (
            <div key={dept} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
              <div className="text-xs text-slate-600 truncate">{dept}</div>
              <div className="text-lg font-bold text-slate-900 mono-num">{count}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Table 3.1 Model Comparison */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex items-center gap-2 mb-3">
          <Award className="w-4 h-4 text-[#0F2942]" />
          <h3 className="font-semibold text-slate-900">Table 3.1: Held-Out Model Comparison</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                <th className="py-2.5 pr-3">Model / Candidate</th>
                <th className="py-2.5 px-3">Accuracy</th>
                <th className="py-2.5 px-3">Macro Precision</th>
                <th className="py-2.5 px-3">Macro Recall</th>
                <th className="py-2.5 px-3">Macro-F1</th>
                <th className="py-2.5 px-3">Log Loss</th>
                <th className="py-2.5 pl-3 text-right">Test Support</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.model_comparison.map((row) => (
                <tr key={row.model_name} className={row.is_selected ? 'bg-teal-50/50 font-medium' : ''}>
                  <td className="py-2.5 pr-3 text-slate-900">
                    {row.model_name}
                    {row.is_selected && (
                      <span className="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-teal-700 text-white">Selected</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 mono-num">{(row.test_accuracy * 100).toFixed(2)}%</td>
                  <td className="py-2.5 px-3 mono-num">{(row.test_macro_precision * 100).toFixed(2)}%</td>
                  <td className="py-2.5 px-3 mono-num">{(row.test_macro_recall * 100).toFixed(2)}%</td>
                  <td className="py-2.5 px-3 mono-num font-semibold text-slate-900">{(row.test_macro_f1 * 100).toFixed(2)}%</td>
                  <td className="py-2.5 px-3 mono-num text-slate-600">
                    {row.test_log_loss != null ? row.test_log_loss.toFixed(4) : '—'}
                  </td>
                  <td className="py-2.5 pl-3 text-right mono-num text-slate-600">{row.test_support}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-department metrics + Confusion Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-900 mb-3">Per-Department Metrics (Held-Out Test)</h3>
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-2">Department</th>
                <th className="py-2 px-2">Precision</th>
                <th className="py-2 px-2">Recall</th>
                <th className="py-2 px-2">F1</th>
                <th className="py-2 pl-2 text-right">Support</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.selected_model_per_department.map((d) => (
                <tr key={d.department}>
                  <td className="py-2 pr-2 font-medium text-slate-900">{d.department}</td>
                  <td className="py-2 px-2 mono-num">{(d.precision * 100).toFixed(1)}%</td>
                  <td className="py-2 px-2 mono-num">{(d.recall * 100).toFixed(1)}%</td>
                  <td className="py-2 px-2 mono-num font-semibold text-teal-800">{(d.f1 * 100).toFixed(1)}%</td>
                  <td className="py-2 pl-2 text-right mono-num text-slate-600">{d.support}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 overflow-x-auto">
          <h3 className="font-semibold text-slate-900 mb-1">Figure 3.2: Held-Out 7×7 Confusion Matrix</h3>
          <p className="text-xs text-slate-500 mb-3">Rows = True Department · Columns = Predicted Department</p>
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr>
                <th className="p-1.5 text-left text-slate-500">True \ Pred</th>
                {cm.labels.map((lbl) => (
                  <th key={lbl} className="p-1.5 text-center font-medium text-slate-700 max-w-[70px] truncate" title={lbl}>
                    {lbl.split(' ')[0]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cm.matrix.map((row, rIdx) => (
                <tr key={cm.labels[rIdx]}>
                  <td className="p-1.5 font-medium text-slate-800 whitespace-nowrap">{cm.labels[rIdx]}</td>
                  {row.map((val, cIdx) => {
                    const isDiag = rIdx === cIdx;
                    const intensity = val / cmMax;
                    const bg =
                      val === 0
                        ? 'bg-slate-50 text-slate-300'
                        : isDiag
                          ? intensity > 0.6
                            ? 'bg-teal-700 text-white font-bold'
                            : 'bg-teal-500 text-white font-semibold'
                          : 'bg-rose-100 text-rose-800 font-semibold';
                    return (
                      <td key={cIdx} className={`p-2 text-center border border-white rounded mono-num ${bg}`}>
                        {val}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Table 3.2 Confidence Threshold Trade-off */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="font-semibold text-slate-900">
              Table 3.2: Confidence Threshold (τ) Coverage vs. Selective Risk Analysis
            </h3>
            <p className="text-xs text-slate-600">{report.selected_model.threshold_selection_policy}</p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
            <button
              type="button"
              onClick={() => setSweepMode('validation')}
              className={`px-3 py-1 rounded-md cursor-pointer ${
                sweepMode === 'validation' ? 'bg-white shadow-xs font-semibold text-slate-900' : 'text-slate-600'
              }`}
            >
              Validation Split (Threshold Selection)
            </button>
            <button
              type="button"
              onClick={() => setSweepMode('test')}
              className={`px-3 py-1 rounded-md cursor-pointer ${
                sweepMode === 'test' ? 'bg-white shadow-xs font-semibold text-slate-900' : 'text-slate-600'
              }`}
            >
              Held-Out Test Split
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-2 pr-3">Threshold τ</th>
                <th className="py-2 px-3">Auto-Routed</th>
                <th className="py-2 px-3">Manual Review</th>
                <th className="py-2 px-3">Coverage</th>
                <th className="py-2 px-3">Review Share</th>
                <th className="py-2 px-3">Auto Errors</th>
                <th className="py-2 pl-3">Selective Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeSweep.map((pt) => {
                const isSelected = Math.abs(pt.threshold - report.selected_model.selected_threshold) < 0.001;
                return (
                  <tr key={pt.threshold} className={isSelected ? 'bg-teal-50/70 font-semibold' : ''}>
                    <td className="py-2 pr-3 mono-num">
                      {pt.threshold.toFixed(2)}
                      {isSelected && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-teal-700 text-white">Selected</span>}
                    </td>
                    <td className="py-2 px-3 mono-num">{pt.auto_routed_count} / {pt.total_evaluated}</td>
                    <td className="py-2 px-3 mono-num">{pt.manual_review_count}</td>
                    <td className="py-2 px-3 mono-num">{(pt.coverage * 100).toFixed(2)}%</td>
                    <td className="py-2 px-3 mono-num">{(pt.review_share * 100).toFixed(2)}%</td>
                    <td className="py-2 px-3 mono-num">{pt.auto_routed_errors}</td>
                    <td className="py-2 pl-3 mono-num text-rose-700">
                      {pt.selective_risk != null ? `${(pt.selective_risk * 100).toFixed(2)}%` : 'Undefined'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Appendix F Test Case Matrix */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-teal-700" />
            <h3 className="font-semibold text-slate-900">Appendix F: Prototype Verification Matrix (TC-01 to TC-10)</h3>
          </div>
          {testMatrix?.executed_at && (
            <span className="text-xs text-slate-500 mono-num">
              Verified via pytest · {new Date(testMatrix.executed_at).toLocaleString()}
            </span>
          )}
        </div>
        {testMatrix && testMatrix.cases.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 px-3">Scenario</th>
                  <th className="py-2 px-3">Setup</th>
                  <th className="py-2 px-3">Expected Behavior</th>
                  <th className="py-2 pl-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {testMatrix.cases.map((tc) => (
                  <tr key={tc.id}>
                    <td className="py-2 pr-3 font-bold mono-num text-slate-900">{tc.id}</td>
                    <td className="py-2 px-3 font-medium text-slate-800">{tc.scenario}</td>
                    <td className="py-2 px-3 text-slate-600">{tc.setup}</td>
                    <td className="py-2 px-3 text-slate-600">{tc.expected_behavior}</td>
                    <td className="py-2 pl-3 text-right">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                          tc.status === 'Pass' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {tc.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Run automated verification script to populate test matrix evidence.</p>
        )}
      </div>
    </div>
  );
};
