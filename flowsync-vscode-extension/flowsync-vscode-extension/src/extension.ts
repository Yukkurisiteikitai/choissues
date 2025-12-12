// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { FlowSyncTasksProvider } from './treeViewProvider'; // Import the TreeDataProvider

let flowSyncStatusBarItem: vscode.StatusBarItem;
let updateInterval: NodeJS.Timeout | undefined;

interface RepositoryInfo {
    owner: string;
    repo: string;
}

/**
 * 現在開いているワークスペースのGitリポジトリ情報を取得します。
 * 複数のワークスペースフォルダがある場合は、最初のGitリポジトリを返します。
 */
async function getRepositoryInfo(): Promise<RepositoryInfo | undefined> {
    console.log('FlowSync: getRepositoryInfo called.');
    if (!vscode.workspace.workspaceFolders || vscode.workspace.workspaceFolders.length === 0) {
        console.log('FlowSync: No workspace folders open.');
        return undefined;
    }

    const gitExtension = vscode.extensions.getExtension('vscode.git');
    if (!gitExtension) {
        console.warn('FlowSync: Git extension not found.');
        return undefined;
    }

    if (!gitExtension.isActive) {
        console.log('FlowSync: Activating Git extension.');
        await gitExtension.activate();
    }

    const git = gitExtension.exports.getAPI(1);
    console.log('FlowSync: Git API obtained.');

    for (const folder of vscode.workspace.workspaceFolders) {
        console.log(`FlowSync: Checking folder: ${folder.uri.fsPath}`);
        // git.repositories をループして、folder.uri に対応するリポジトリを探す
        for (const repository of git.repositories) {
            // ワークスペースフォルダがリポジトリのルートと一致するか、またはその子であるか
            if (folder.uri.toString().startsWith(repository.rootUri.toString())) {
                console.log(`FlowSync: Git repository found for folder: ${folder.uri.fsPath} at root: ${repository.rootUri.fsPath}`);
                const remote = repository.state.remotes.find((r: any) => r.name === 'origin');
                if (remote && remote.pushUrl) {
                    console.log(`FlowSync: Origin remote pushUrl: ${remote.pushUrl}`);
                    const match = remote.pushUrl.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/i);
                    if (match && match[1] && match[2]) {
                        console.log(`FlowSync: Extracted owner: ${match[1]}, repo: ${match[2]}`);
                        return { owner: match[1], repo: match[2] };
                    }
                } else {
                    console.log('FlowSync: No origin remote or pushUrl found for this repository.');
                }
            }
        }
        console.log('FlowSync: No matching Git repository found for this folder in git.repositories.');
    }
    console.log('FlowSync: No valid Git repository info found.');
    return undefined;
}


// Function to update the status bar item
async function updateStatusBar() {
    try {
        console.log('FlowSync: updateStatusBar called.');
        const repoInfo = await getRepositoryInfo();
        let url = 'http://localhost:3000/daily-plan';
        if (repoInfo && repoInfo.owner && repoInfo.repo) {
            url += `?owner=${repoInfo.owner}&repo=${repoInfo.repo}`;
            console.log(`FlowSync: Constructed URL with repo info: ${url}`);
        } else {
            console.warn('FlowSync: Could not determine repository info. Fetching all assigned issues.');
            console.log(`FlowSync: Constructed URL without repo info: ${url}`);
        }

        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json() as { selectedTasks: any[] }; // 型アサーションを追加

        if (data.selectedTasks && data.selectedTasks.length > 0) {
            const currentTask = data.selectedTasks[0]; // 最初のタスクを表示
            const labels = currentTask.labels && currentTask.labels.length > 0 ? `[${currentTask.labels.filter(Boolean).join(', ')}] ` : '';
            flowSyncStatusBarItem.text = `$(sync) FlowSync: ${labels}${currentTask.title} (#${currentTask.number})`;
            flowSyncStatusBarItem.tooltip = `Current Task: ${currentTask.title}`;
        } else {
            flowSyncStatusBarItem.text = `$(sync) FlowSync: No tasks for today`;
            flowSyncStatusBarItem.tooltip = 'No tasks assigned for today.';
        }
    } catch (error: any) {
        console.error('FlowSync: Error fetching daily plan for status bar:', error);
        flowSyncStatusBarItem.text = `$(warning) FlowSync: Error`;
        flowSyncStatusBarItem.tooltip = `Error: ${error.message}`;
    }
}

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {
    try {
        console.log('Congratulations, your extension "flowsync-vscode-extension" is now active!');

        // Create a status bar item
        try {
            flowSyncStatusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 999);
            flowSyncStatusBarItem.text = `$(sync) FlowSync: Initializing...`;
            flowSyncStatusBarItem.tooltip = 'FlowSync Status';
            flowSyncStatusBarItem.show();
            console.log('FlowSync Status Bar Item created and shown.');
        } catch (error) {
            console.error('Error creating or showing status bar item:', error);
            vscode.window.showErrorMessage('FlowSync: Failed to create status bar item.');
            return;
        }

        context.subscriptions.push(flowSyncStatusBarItem);

        // Initial update for status bar
        updateStatusBar();

        // Update every 60 seconds for status bar
        updateInterval = setInterval(updateStatusBar, 60 * 1000);
        context.subscriptions.push({
            dispose: () => clearInterval(updateInterval!)
        });

        // Register the Tree View Provider
        const flowSyncTasksProvider = new FlowSyncTasksProvider();
        vscode.window.createTreeView('flowSyncTasks', { treeDataProvider: flowSyncTasksProvider });
        context.subscriptions.push(flowSyncTasksProvider); // Ensure provider is disposed

        const disposable = vscode.commands.registerCommand('flowsync-vscode-extension.helloWorld', () => {
            vscode.window.showInformationMessage('Hello World from flowsync-vscode-extension!');
        });

        context.subscriptions.push(disposable);
    } catch (error) {
        console.error('Error activating FlowSync extension:', error);
        vscode.window.showErrorMessage('FlowSync: Failed to activate extension.');
    }
}

// This method is called when your extension is deactivated
export function deactivate() {
    if (updateInterval) {
        clearInterval(updateInterval);
    }
}
