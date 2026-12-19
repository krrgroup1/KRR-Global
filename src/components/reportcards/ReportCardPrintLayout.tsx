import React from 'react';

export const ReportCardPrintLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return <div className="report-card-document w-full">{children}</div>;
};
