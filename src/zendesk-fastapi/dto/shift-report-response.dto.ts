export class ShiftReportResponseDto {
  _id: string;
  shift_report: string;
  start_date: string;
  end_date: string;
  created_at: string;
  type: 'concise' | 'detailed' | 'issues_specific';
  conversations_analyzed: number;
}
