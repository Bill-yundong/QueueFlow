export interface TestResult {
  testId: string;
  testName: string;
  category: string;
  module: string;
  status: 'PASS' | 'FAIL' | 'SKIP';
  error?: string;
  originalExpectation: string;
  actualResult: string;
  coverage: 'FULL' | 'PARTIAL' | 'NONE';
  notes?: string;
}

export interface TestCategory {
  categoryId: string;
  categoryName: string;
  originalDesign: string;
  tests: TestResult[];
}

export interface IntegrationTestReport {
  reportVersion: string;
  projectName: string;
  testDate: string;
  overallStatus: 'PASS' | 'FAIL' | 'PARTIAL';
  summary: {
    total: number;
    passed: number;
    failed: number;
    skipped: number;
    fullCoverage: number;
    partialCoverage: number;
  };
  bugFixes: BugFixInfo[];
  categories: TestCategory[];
  compatibilityAnalysis: string;
  recommendations: string[];
}

export interface BugFixInfo {
  bugId: string;
  description: string;
  originalFile: string;
  fixedFile: string;
  impact: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  fixType: 'RENAME' | 'MODIFY' | 'ADD';
  rootCause: string;
  validation: string;
}