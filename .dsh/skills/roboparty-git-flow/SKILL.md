---
name: roboparty-git-flow
description: "RoboParty 工具链仓库的代码提交流程：每个功能从最新 main 创建 feat/<ascii-slug> 分支，用中文 feat: 提交信息提交，验证并自检后合并回 main、推送并清理分支。"
whenToUse: "当用户要求提交代码、创建功能分支、合并或推送本仓库时加载；在任何 git add、git commit、git merge 或 git push 前，必须先调用 skill 工具加载本 skill。"
---

# RoboParty Git 功能分支流

适用仓库：`D:\devtools\toolchain-assistant`

远端：`origin`（`https://github.com/dgldgl123456/devtools.git`）

默认分支：`main`

在用户要求“提交代码”时，先加载本 skill，再执行任何 Git 变更。一次提交的默认完整流程是：**功能分支 → 中文 feat 提交 → 验证 → 自检 → 自合并 → 推送 main → 删除分支**。如果用户明确说只做本地提交，则不推送；如果用户要求 PR，则按 PR 流程执行。

## 强制规则

- 不直接在 `main` 上提交。一个新功能对应一个功能分支；同一功能分支可以包含多个提交，不要为每个提交反复开分支。
- 分支名使用 `feat/<ascii-slug>`，必须是英文小写、短横线连接的 ASCII slug，例如 `feat/rdkx5-serial-network`。不要把中文、空格或下划线写进分支名。
- 功能提交信息使用：`feat: <中文功能说明>`。`feat` 必须是 ASCII 小写，冒号后一个空格，说明用中文，简洁描述能力，不以句号结尾。例：
  - `feat: 支持 RDK X5 串口控制台一键配网`
  - `feat: 支持静态 IPv4 配网`
  - 同一功能分支中的修复、测试、文档提交，可分别用 `fix:`、`test:`、`docs:`、`refactor:` 的中文说明。
- 不强制推送 `main`，不使用 `--no-verify`，不丢弃用户未提交的修改。
- 只暂存本功能相关文件。`node_modules/`、`out/`、`release/`、`artifacts/`、`*.tsbuildinfo` 不应进入提交。
- 验证必须真实执行；没有执行的检查不能写成已通过。

## 1. 预检

```powershell
git rev-parse --show-toplevel
git status --short --branch
git branch --show-current
git remote -v
```

- 确认目标是 `D:\devtools\toolchain-assistant`，远端为 `origin`。
- 工作区有修改时，先辨认这些修改属于哪个功能。不要把无关修改一起提交。
- 如果当前已在同一功能的功能分支上，继续使用该分支，不重复创建。
- 如果当前在 `main` 且工作区干净，按下一步创建分支。
- 如果当前在 `main` 且有本功能的未提交修改，可以直接切出新分支把修改带过去；如果是不相关的修改，先停止并说明，不要 `git reset --hard` 或 `git stash` 掉用户的工作。

## 2. 从最新 main 开功能分支

```powershell
git switch main
git fetch origin
git pull --ff-only origin main
git switch -c feat/<ascii-slug>
```

- 从 `main` 拉分支前先同步远端。
- 本机 GitHub HTTPS 偶尔出现 `Recv failure: Connection was reset`。重试同步时可使用：

```powershell
git -c http.version=HTTP/1.1 fetch origin
git -c http.version=HTTP/1.1 pull --ff-only origin main
```

- 如果网络仍不可用，明确告诉用户当前无法确认最新 `main`，不要假装已同步。
- 如果分支名已存在，确认它是否为本任务之前创建的分支；同一功能复用，不覆盖、不删除别人的分支。

## 3. 实现并验证

- 在本功能分支上修改代码。
- 根据改动范围执行实际检查。本仓库常用：

```powershell
npm run typecheck
npm run test:ui
```

- 只改文档或 skill 时至少检查 diff；涉及运行时逻辑时执行相关类型检查和 UI 测试。UI 端到端测试会构建并重写 `artifacts/`（已被忽略）。
- 有失败就先修复；不要在测试失败的状态下合并。

## 4. 提交

```powershell
git status --short
git add <本次相关文件或目录>
git diff --cached --stat
git diff --cached --name-only
git diff --cached --check
git commit -m "feat: <中文功能说明>"
```

- 优先显式添加文件。只有确认工作区没有无关修改时才能 `git add -A`。
- 提交前确认暂存列表不包含构建产物、安装包、日志、密钥或本机私有文件。
- 保持仓库的提交签名配置；如签名失败，修复签名环境后再提交，不要擅自关闭签名。
- 一个功能可以按逻辑拆成多个提交，但每个提交都要有清楚的中英文类型与中文说明。

## 5. 自检后自合并

```powershell
git diff --stat main...HEAD
git log --oneline main..HEAD
git switch main
git fetch origin
git pull --ff-only origin main
git merge --no-ff feat/<ascii-slug> -m "merge: 合并 feat/<ascii-slug> 到 main"
```

- 合并前检查 diff 范围和全部提交，确认没有混入无关改动。
- 默认使用 `--no-ff` 保留功能分支边界。用户明确要求 squash 或 rebase 时，遵循用户指定的方式。
- 如果 `main` 在分支创建后又前进，先同步并处理差异，再在功能分支上重新验证，之后才合并。
- 如果出现冲突，停止并解决冲突；解决后在合并结果上重新运行验证。不要用强制推送掩盖问题。
- 合并后在 `main` 上至少再跑一次相关快速检查（例如 `npm run typecheck`）；失败则不推送并修复。

## 6. 推送并清理

```powershell
git push origin main
git branch -d feat/<ascii-slug>
```

- 合并且推送成功后，删除本地功能分支。
- 只有把功能分支推送到 remote 用于 PR 或协作时，才需要再执行 `git push origin --delete feat/<ascii-slug>`。
- 如果用户要求 PR：先 `git push -u origin feat/<ascii-slug>`，创建 PR，自检后合并；随后同步 `main` 并删除远程功能分支。默认单人流程不需要推送功能分支，直接本地自合并并推送 `main` 即可。
- 推送时若再次出现连接重置，用 `git -c http.version=HTTP/1.1 push origin main` 重试。不要用 `--force` 或 `--force-with-lease` 改写远端历史。
- 推送失败时不要删除分支，也不要声称已推送；把真实 Git 报错和本地提交状态告诉用户。

## 完成时报告

用中文简短报告：

- 功能分支名和分支状态；
- 提交 hash 与提交信息；
- 是否已合并到 `main`；合并提交 hash；
- 测试/检查是否实际执行及结果；
- `main` 是否已推送到 `origin`；
- 功能分支是否已清理。
