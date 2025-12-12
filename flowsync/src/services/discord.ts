// src/services/discord.ts

import { Client, GatewayIntentBits, TextChannel } from 'discord.js';

interface Task {
  number: number;
  title: string;
  labels?: (string | undefined)[];
}

let discordClient: Client | null = null;

/**
 * Discordクライアントを初期化する関数。
 * @param token Discord Bot Token
 */
export function initializeDiscordClient(token: string): void {
  if (!token) {
    console.error('Discord Bot Token is not provided.');
    return;
  }
  discordClient = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });

  discordClient.on('ready', () => {
    console.log(`Logged in as ${discordClient?.user?.tag}!`);
  });

  discordClient.login(token).catch(error => {
    console.error('Failed to login to Discord:', error);
    discordClient = null; // ログイン失敗時はクライアントをリセット
  });
}

/**
 * Discordチャンネルに今日のタスクプレイリストを送信するプレースホルダー関数。
 * @param channelId 送信するDiscordチャンネルのID
 * @param availableSlots 今日の空きスロット数
 * @param tasks 選定されたタスクのリスト
 */
export async function sendDailyPlanToDiscord(
  channelId: string,
  availableSlots: number,
  tasks: Task[]
): Promise<void> {
  if (!discordClient || !discordClient.isReady()) {
    console.error('Discord client is not initialized or not ready.');
    return;
  }

  const channel = await discordClient.channels.fetch(channelId);

  if (!channel || !(channel instanceof TextChannel)) {
    console.error(`Discord channel with ID ${channelId} not found or is not a text channel.`);
    return;
  }

  let messageContent = `🤖 FlowSync: 今日の空き時間は ${availableSlots}スロット です。\n\n`;
  tasks.forEach((task, index) => {
    const labels = task.labels && task.labels.length > 0 ? `[${task.labels.filter(Boolean).join(', ')}] ` : '';
    messageContent += `${index + 1}. ${labels}${task.title} (#${task.number})\n`;
  });
  messageContent += `\n[承認して開始] [再生成]`; // TODO: ボタンの実装

  try {
    await channel.send(messageContent);
    console.log('Daily plan sent to Discord.');
  } catch (error) {
    console.error('Failed to send daily plan to Discord:', error);
  }
}
