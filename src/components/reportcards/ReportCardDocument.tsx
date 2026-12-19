import React from 'react';
import { FrontCover, ReportCardDisplayLang, ReportCardPageSharedProps } from './FrontCover';
import { AcademicEvaluationPages } from './AcademicEvaluationPages';
import { GradingReferencePage } from './GradingReferencePage';
import { TeacherCommentsBank } from './TeacherCommentsBank';
import { ConductEvaluationPage } from './ConductEvaluationPage';
import { ApprovalAndSignatureSection } from './ApprovalAndSignatureSection';
import { BackCover } from './BackCover';

export interface ReportCardDocumentProps {
  reportCard: any;
  schoolName?: string;
  schoolMotto?: string;
  schoolAddress?: string;
  schoolContact?: string;
  ministryLabels?: Record<string, string>;
  language?: ReportCardDisplayLang;
  customDict?: { en?: Record<string, string>; fr?: Record<string, string> };
}

const DEFAULT_PAGE_ORDER = [
  'front_cover',
  'academic_evaluation',
  'grading_reference',
  'teacher_comments_bank',
  'conduct_and_signatures',
  'back_cover',
];

export const ReportCardDocument: React.FC<ReportCardDocumentProps> = ({
  reportCard,
  schoolName = '',
  schoolMotto = '',
  schoolAddress = '',
  schoolContact = '',
  ministryLabels = {},
  language,
  customDict,
}) => {
  if (!reportCard) return null;

  const tpl = reportCard.templateSnapshot || reportCard.template_snapshot || {};
  const primaryColor = tpl.primaryColor || '#1e3a8a';
  const accentColor = tpl.accentColor || '#0f172a';
  const resolvedLang: ReportCardDisplayLang =
    language ||
    (reportCard.language === 'en' || reportCard.language === 'fr' ? reportCard.language : 'bilingual');

  const pageOrder: string[] = Array.isArray(tpl.pageOrder) && tpl.pageOrder.length > 0 ? tpl.pageOrder : DEFAULT_PAGE_ORDER;
  const includedSet = new Set<string>(
    Array.isArray(tpl.includedPages) && tpl.includedPages.length > 0 ? tpl.includedPages : DEFAULT_PAGE_ORDER
  );

  const sharedProps: ReportCardPageSharedProps = {
    reportCard,
    schoolName,
    schoolMotto,
    schoolAddress,
    schoolContact,
    ministryLabels,
    language: resolvedLang,
    customDict,
    primaryColor,
    accentColor,
  };

  return (
    <>
      {pageOrder.map((pageId) => {
        if (!includedSet.has(pageId)) return null;
        if (pageId === 'front_cover') {
          return <FrontCover key={pageId} {...sharedProps} />;
        }
        if (pageId === 'academic_evaluation') {
          return <AcademicEvaluationPages key={pageId} {...sharedProps} />;
        }
        if (pageId === 'grading_reference') {
          return <GradingReferencePage key={pageId} {...sharedProps} />;
        }
        if (pageId === 'teacher_comments_bank') {
          return <TeacherCommentsBank key={pageId} {...sharedProps} />;
        }
        if (pageId === 'conduct_and_signatures') {
          return (
            <section key={pageId} className="report-card-page flex flex-col justify-between">
              <ConductEvaluationPage {...sharedProps} />
              <div className="pt-4">
                <ApprovalAndSignatureSection {...sharedProps} />
              </div>
            </section>
          );
        }
        if (pageId === 'back_cover') {
          return <BackCover key={pageId} {...sharedProps} />;
        }
        return null;
      })}
    </>
  );
};
