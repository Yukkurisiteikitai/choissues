// src/services/taskScheduler.ts

interface GitHubIssue {
  id: number;
  number: number;
  title: string;
  url: string;
  labels?: (string | undefined)[];
}

/**
 * GitHub Issuesと利用可能なスロット数に基づいて、今日のタスクプレイリストを選定するプレースホルダー関数。
 * @param issues GitHubから取得したIssueのリスト
 * @param availableSlots 利用可能なスロット数
 * @returns 選定されたタスクのリスト
 */
export function selectTasksForToday(issues: GitHubIssue[], availableSlots: number): GitHubIssue[] {
  console.log(`Selecting tasks for today with ${availableSlots} available slots (placeholder)...`);
  // TODO: 優先度ラベル、サイズラベル、過去の実績などに基づいてタスクを選定するロジックを実装
  // 現時点では、単純に利用可能なスロット数に応じてIssueを返す
  return issues.slice(0, availableSlots);
}
