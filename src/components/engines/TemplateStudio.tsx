import React, { useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useEngine } from '../../context/EngineContext.tsx';
import { TemplateEngine, STANDARD_TOKENS } from '../../engine/template/TemplateEngine.ts';
import { FileText, Eye, Printer, Copy, Check, Sparkles, MessageSquare } from 'lucide-react';
import { DocumentTemplate, MessageTemplate, Subject } from '../../types/index.ts';

export const TemplateStudio: React.FC = () => {
  const { currentSchool } = useTenant();
  const { templates, messageTemplates, students, subjects, getStudentResults } = useEngine();

  const [activeSubTab, setActiveSubTab] = useState<'documents' | 'messages' | 'tokens'>('documents');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    templates[0]?.id || 'tmpl_report_card_oakridge'
  );
  const [selectedMessageId, setSelectedMessageId] = useState<string>(
    messageTemplates[0]?.id || 'msg_grade_published'
  );

  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const selectedTemplate =
    templates.find((t) => t.id === selectedTemplateId) || templates[0];
  const selectedMessage =
    messageTemplates.find((m) => m.id === selectedMessageId) || messageTemplates[0];

  const student = students[0];
  const studentResults = student ? getStudentResults(student.id) : [];

  const subjectsMap: Map<string, Subject> = new Map(subjects.map((s) => [s.id, s]));

  const compilationContext = {
    school: currentSchool,
    student,
    className: 'Grade 10-A (Honors)',
    academicYear: '2025-2026',
    term: 'First Semester',
    results: studentResults,
    subjectsMap,
    summary: {
      studentId: student?.id || 'stu_001',
      academicYearId: 'ay_2025',
      termId: 'term_1',
      classSectionId: 'sec_10a',
      weightedAverage: 92.8,
      termGpa: 3.75,
      overallRank: 1,
      totalStudentsInClass: 28,
      attendancePercentage: 98,
      conductRating: 'Excellent' as const,
      principalRemarks: 'Outstanding intellectual curiosity and exemplary work ethic.',
    },
  };

  const copyToken = (tok: string) => {
    navigator.clipboard.writeText(tok);
    setCopiedToken(tok);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  return (
    <div className="space-y-6 p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1">
            <FileText className="w-4 h-4" />
            <span>Template Engine • Engine 4</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Document & Message Template Engine</h2>
          <p className="text-xs text-slate-500">
            Design white-label report cards, official transcripts, invoices, and dynamic notification templates.
          </p>
        </div>

        {/* Sub-tab switcher */}
        <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveSubTab('documents')}
            className={`px-3 py-1.5 rounded-md transition-all ${
              activeSubTab === 'documents'
                ? 'bg-white text-blue-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Official Documents
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('messages')}
            className={`px-3 py-1.5 rounded-md transition-all ${
              activeSubTab === 'messages'
                ? 'bg-white text-blue-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Email / SMS Templates
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('tokens')}
            className={`px-3 py-1.5 rounded-md transition-all ${
              activeSubTab === 'tokens'
                ? 'bg-white text-blue-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Token Catalog
          </button>
        </div>
      </div>

      {/* Documents Sub-Tab */}
      {activeSubTab === 'documents' && selectedTemplate && (
        <div className="space-y-6">
          {/* Template Selector & Print trigger */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div className="flex items-center space-x-3 w-full sm:w-auto">
              <span className="text-xs font-bold text-slate-700 whitespace-nowrap">Template:</span>
              <select
                value={selectedTemplate.id}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full sm:w-72 bg-white text-xs font-semibold px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-hidden"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-lg shadow-xs transition-colors flex items-center space-x-2"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Export PDF</span>
            </button>
          </div>

          {/* Live Document Layout Preview Frame */}
          <div className="bg-white border-2 border-slate-300 rounded-xl p-8 shadow-xl max-w-4xl mx-auto space-y-6 font-sans">
            {/* Header Content */}
            <div
              dangerouslySetInnerHTML={{
                __html: TemplateEngine.interpolateTokens(
                  selectedTemplate.headerContentHtml,
                  compilationContext
                ),
              }}
            />

            {/* Dynamic Subject Table Injection */}
            {selectedTemplate.type === 'report_card' && (
              <div
                dangerouslySetInnerHTML={{
                  __html: TemplateEngine.generateSubjectTableHtml(
                    selectedTemplate.subjectTableColumns,
                    studentResults,
                    subjectsMap
                  ),
                }}
              />
            )}

            {/* Body Content */}
            <div
              dangerouslySetInnerHTML={{
                __html: TemplateEngine.interpolateTokens(
                  selectedTemplate.bodyContentHtml,
                  compilationContext
                ),
              }}
            />

            {/* Footer Content */}
            <div
              dangerouslySetInnerHTML={{
                __html: TemplateEngine.interpolateTokens(
                  selectedTemplate.footerContentHtml,
                  compilationContext
                ),
              }}
            />

            {/* Signatures */}
            {selectedTemplate.signatureBlocks.length > 0 && (
              <div className="grid grid-cols-2 gap-8 pt-8 mt-8 border-t border-slate-200">
                {selectedTemplate.signatureBlocks.map((sig, idx) => (
                  <div key={idx} className="text-center space-y-2">
                    <div className="h-10 border-b border-slate-400 w-48 mx-auto" />
                    <div className="text-xs font-bold text-slate-800">{sig.signatoryName || sig.title}</div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">{sig.title}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Messages Sub-Tab */}
      {activeSubTab === 'messages' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {messageTemplates.map((msg) => {
              const interpolatedBody = TemplateEngine.interpolateTokens(msg.body, compilationContext);
              const interpolatedSubject = msg.subject
                ? TemplateEngine.interpolateTokens(msg.subject, compilationContext)
                : undefined;

              return (
                <div
                  key={msg.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">{msg.name}</span>
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                        {msg.channel}
                      </span>
                    </div>

                    {interpolatedSubject && (
                      <div className="text-xs font-semibold text-slate-800 bg-slate-50 p-2 rounded border border-slate-100">
                        <span className="text-slate-400 font-normal">Subject: </span>
                        {interpolatedSubject}
                      </div>
                    )}

                    <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded border border-slate-100 whitespace-pre-wrap font-sans leading-relaxed">
                      {interpolatedBody}
                    </div>
                  </div>

                  <div className="text-[10px] text-slate-400 pt-2 border-t border-slate-100">
                    Trigger Event: <span className="font-mono text-slate-600">{msg.triggerEvent}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Token Catalog Sub-Tab */}
      {activeSubTab === 'tokens' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Standard Available Tokens Catalog</h3>
              <p className="text-xs text-slate-500">
                Click any token to copy it into your custom templates.
              </p>
            </div>
            {copiedToken && (
              <span className="text-xs text-emerald-600 font-bold bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200 flex items-center space-x-1">
                <Check className="w-3.5 h-3.5" />
                <span>Copied {copiedToken}!</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {STANDARD_TOKENS.map((t) => (
              <button
                key={t.token}
                type="button"
                onClick={() => copyToken(t.token)}
                className="p-3 bg-slate-50 hover:bg-blue-50/60 border border-slate-200 hover:border-blue-300 rounded-lg text-left transition-all space-y-1 group"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-blue-700 group-hover:text-blue-900">
                    {t.token}
                  </span>
                  <span className="text-[9px] uppercase font-bold text-slate-400 bg-slate-200/60 px-1.5 py-0.5 rounded">
                    {t.category}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-800">{t.label}</div>
                <div className="text-[11px] text-slate-500">{t.description}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
