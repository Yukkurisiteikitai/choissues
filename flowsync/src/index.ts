import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { Octokit } from 'octokit'
import 'dotenv/config' // 環境変数をロード

import { calculateAvailableSlots } from './services/calendar'
import { selectTasksForToday } from './services/taskScheduler'
import { initializeDiscordClient, sendDailyPlanToDiscord } from './services/discord'

const app = new Hono()

// 環境変数のチェック
const GITHUB_TOKEN = process.env.GITHUB_TOKEN
const GITHUB_USERNAME = process.env.GITHUB_USERNAME
const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN
const DISCORD_CHANNEL_ID = process.env.DISCORD_CHANNEL_ID

if (!GITHUB_TOKEN || !GITHUB_USERNAME) {
  console.error('GITHUB_TOKEN and GITHUB_USERNAME must be set in environment variables.')
  // process.exit(1); // 開発中はコメントアウトして、起動できるようにしておく
}
if (!DISCORD_BOT_TOKEN || !DISCORD_CHANNEL_ID) {
  console.warn('DISCORD_BOT_TOKEN and DISCORD_CHANNEL_ID are not fully configured. Discord notifications will not work.')
} else {
  initializeDiscordClient(DISCORD_BOT_TOKEN)
}


const octokit = new Octokit({
  auth: GITHUB_TOKEN,
})

app.get('/', (c) => {
  return c.text('Hello FlowSync!')
})

app.get('/github/issues', async (c) => {
  if (!GITHUB_USERNAME) {
    return c.json({ error: 'GitHub username not configured.' }, 500)
  }

  try {
    const { data: issues } = await octokit.rest.issues.listForAuthenticatedUser({
      state: 'open',
      assignee: GITHUB_USERNAME,
      per_page: 100, // 一度に取得するIssueの最大数
    })

    const issueList = issues.map(issue => ({
      id: issue.id,
      number: issue.number,
      title: issue.title,
      url: issue.html_url,
      labels: issue.labels?.map(label => typeof label === 'string' ? label : label.name),
    }))

    return c.json(issueList)
  } catch (error: any) {
    console.error('Error fetching GitHub issues:', error)
    return c.json({ error: 'Failed to fetch GitHub issues', details: error.message }, 500)
  }
})

// 朝のバッチ処理をシミュレートするエンドポイント
app.get('/daily-plan', async (c) => {
  try {
    // 1. Google Calendarから空き時間を計算
    const availableSlots = calculateAvailableSlots()

    // 2. GitHub Issuesを取得
    if (!GITHUB_USERNAME) {
      return c.json({ error: 'GitHub username not configured for daily plan.' }, 500)
    }

    const repoName = c.req.query('repo'); // クエリパラメータからリポジトリ名を取得

    let githubIssues;
    if (repoName) {
      // 特定のリポジトリのIssueを取得
      // ownerはGITHUB_USERNAMEと仮定
      console.log(`Fetching issues for repo: ${GITHUB_USERNAME}/${repoName}`);
      const { data } = await octokit.rest.issues.listForRepo({
        owner: GITHUB_USERNAME,
        repo: repoName,
        state: 'open',
        assignee: GITHUB_USERNAME,
        per_page: 100,
      });
      githubIssues = data;
    } else {
      // リポジトリが指定されていない場合は、認証ユーザーにアサインされたすべてのIssueを取得
      console.log('Fetching all issues for authenticated user.');
      const { data } = await octokit.rest.issues.listForAuthenticatedUser({
        state: 'open',
        assignee: GITHUB_USERNAME,
        per_page: 100,
      });
      githubIssues = data;
    }

    const issues = githubIssues.map(issue => ({
      id: issue.id,
      number: issue.number,
      title: issue.title,
      url: issue.html_url,
      labels: issue.labels?.map(label => typeof label === 'string' ? label : label.name),
    }))

    // 3. タスクを選定
    const selectedTasks = selectTasksForToday(issues, availableSlots)

    // 4. Discordに通知
    if (DISCORD_BOT_TOKEN && DISCORD_CHANNEL_ID) {
      await sendDailyPlanToDiscord(DISCORD_CHANNEL_ID, availableSlots, selectedTasks)
    } else {
      console.warn('Discord notification skipped: DISCORD_BOT_TOKEN or DISCORD_CHANNEL_ID not set.')
    }

    return c.json({
      message: 'Daily plan generated and (attempted to be) sent to Discord.',
      availableSlots,
      selectedTasks,
    })
  } catch (error: any) {
    console.error('Error generating daily plan:', error)
    return c.json({ error: 'Failed to generate daily plan', details: error.message }, 500)
  }
})


const port = 3000
console.log(`Server is running on port ${port}`)

serve({
  fetch: app.fetch,
  port
})