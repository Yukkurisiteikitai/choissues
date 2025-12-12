import * as vscode from 'vscode';

interface Task {
    number: number;
    title: string;
    url: string;
    labels?: (string | undefined)[];
}

interface RepositoryInfo {
    owner: string;
    repo: string;
}

/**
 * 現在開いているワークスペースのGitリポジトリ情報を取得します。
 * 複数のワークスペースフォルダがある場合は、最初のGitリポジトリを返します。
 */
async function getRepositoryInfo(): Promise<RepositoryInfo | undefined> {
    console.log('FlowSync: getRepositoryInfo called from Tree View.');
    if (!vscode.workspace.workspaceFolders || vscode.workspace.workspaceFolders.length === 0) {
        console.log('FlowSync: No workspace folders open in Tree View.');
        return undefined;
    }

    const gitExtension = vscode.extensions.getExtension('vscode.git');
    if (!gitExtension) {
        console.warn('FlowSync: Git extension not found in Tree View.');
        return undefined;
    }

    if (!gitExtension.isActive) {
        console.log('FlowSync: Activating Git extension in Tree View.');
        await gitExtension.activate();
    }

    const git = gitExtension.exports.getAPI(1);

    for (const folder of vscode.workspace.workspaceFolders) {
        console.log(`FlowSync: Checking folder in Tree View: ${folder.uri.fsPath}`);
        // git.repositories をループして、folder.uri に対応するリポジトリを探す
        for (const repository of git.repositories) {
            // ワークスペースフォルダがリポジトリのルートと一致するか、またはその子であるか
            if (folder.uri.toString().startsWith(repository.rootUri.toString())) {
                console.log(`FlowSync: Git repository found for folder in Tree View: ${folder.uri.fsPath} at root: ${repository.rootUri.fsPath}`);
                const remote = repository.state.remotes.find((r: any) => r.name === 'origin');
                if (remote && remote.pushUrl) {
                    console.log(`FlowSync: Origin remote pushUrl in Tree View: ${remote.pushUrl}`);
                    const match = remote.pushUrl.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/i);
                    if (match && match[1] && match[2]) {
                        console.log(`FlowSync: Extracted owner in Tree View: ${match[1]}, repo: ${match[2]}`);
                        return { owner: match[1], repo: match[2] };
                    }
                } else {
                    console.log('FlowSync: No origin remote or pushUrl found for this repository in Tree View.');
                }
            }
        }
        console.log('FlowSync: No matching Git repository found for this folder in git.repositories in Tree View.');
    }
    console.log('FlowSync: No valid Git repository info found in Tree View.');
    return undefined;
}

export class FlowSyncTasksProvider implements vscode.TreeDataProvider<Task>, vscode.Disposable { // Disposableを実装
    private _onDidChangeTreeData: vscode.EventEmitter<Task | undefined | void> = new vscode.EventEmitter<Task | undefined | void>();
    readonly onDidChangeTreeData: vscode.Event<Task | undefined | void> = this._onDidChangeTreeData.event;

    private tasks: Task[] = [];
    private intervalId: NodeJS.Timeout; // タイマーIDを保持

    constructor() {
        console.log('FlowSyncTasksProvider initialized.');
        this.fetchTasks();
        // Refresh tasks every minute
        this.intervalId = setInterval(() => this.fetchTasks(), 60 * 1000);
    }

    async fetchTasks() {
        console.log('Fetching tasks for Tree View...');
        try {
            const repoInfo = await getRepositoryInfo();
            let url = 'http://localhost:3000/daily-plan';
            if (repoInfo && repoInfo.owner && repoInfo.repo) {
                url += `?owner=${repoInfo.owner}&repo=${repoInfo.repo}`;
                console.log(`FlowSync: Constructed URL with repo info for Tree View: ${url}`);
            } else {
                console.warn('FlowSync: Could not determine repository info for Tree View. Fetching all assigned issues.');
                console.log(`FlowSync: Constructed URL without repo info for Tree View: ${url}`);
            }

            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const data = await response.json() as { selectedTasks: any[] }; // 型アサーションを追加
            this.tasks = data.selectedTasks || [];
            console.log('Tasks fetched for Tree View:', this.tasks.length, 'tasks.');
            this._onDidChangeTreeData.fire();
        } catch (error: any) {
            console.error('FlowSync: Error fetching daily plan for Tree View:', error);
            vscode.window.showErrorMessage(`FlowSync: Failed to load tasks: ${error.message}`);
            this.tasks = [];
            this._onDidChangeTreeData.fire();
        }
    }

    getTreeItem(element: Task): vscode.TreeItem {
        const labels = element.labels && element.labels.length > 0 ? `[${element.labels.filter(Boolean).join(', ')}] ` : '';
        const treeItem = new vscode.TreeItem(`${labels}${element.title} (#${element.number})`);
        treeItem.tooltip = element.title;
        treeItem.command = {
            command: 'vscode.open', // Open URL command
            title: 'Open Issue',
            arguments: [vscode.Uri.parse(element.url)]
        };
        return treeItem;
    }

    getChildren(element?: Task): Thenable<Task[]> {
        console.log('getChildren called. Element:', element, 'Tasks:', this.tasks.length);
        if (element) {
            return Promise.resolve([]); // No children for tasks
        } else {
            return Promise.resolve(this.tasks);
        }
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    dispose() {
        console.log('FlowSyncTasksProvider disposed. Clearing interval.');
        clearInterval(this.intervalId);
    }
}