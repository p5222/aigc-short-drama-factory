# 漫角：安全、任务调度与素材画布迭代

更新：2026-12-02。状态：发布前验证中，尚未部署。工作区已可信，依赖安装和 Prisma 客户端生成已完成。本文记录实施边界，最终生产验收将在发布后补充。

## 已实现

| 范围 | 实现 | 验证与边界 |
| --- | --- | --- |
| 依赖安全 | Effect 锁定 3.22.1；picomatch 4.x 锁定 4.0.7；保留完整安全门禁 | 冻结安装、Prisma 生成、类型检查及 `pnpm audit --audit-level=low` 通过；CI 待执行 |
| 文本任务 | 独立 Worker 入口及存活心跳；保留内嵌模式 | 沿用任务、快照、租约和计费处理器；生产尚未切换 |
| 并发恢复 | 原子全局并发/速率策略核对、分页恢复、最多 8 路分发、查询索引 | 多副本配置不一致拒绝启动；真实并发验证待执行 |
| 图片/视频任务 | 原任务与冻结积分进入持久队列，数据库恢复 Redis 分发；独立/内嵌 Worker 共用处理器 | PostgreSQL/Redis 专项及旧视频迁移检查通过，覆盖重复请求、崩溃前后、原报价、取消、实际 Worker 与视频延迟查询；全量回归待完成 |
| 媒体进程 | FFmpeg/本地 TTS 共用有界 FIFO 准入 | 每进程计数；不等同跨机器图片/视频供应商队列 |
| 图片对比 | 并排、滑动、叠加、按住切换、左右交换；历史版本比较 | 桌面/手机、键盘/指针取消、浅色/深色浏览器用例通过 |
| 可编辑画布 | React Flow 节点拖动、键盘移动、连线、引用增删、搜索、分页、缩放；布局与引用原子保存 | 真实数据库与浏览器专项检查通过；不自动提交生成或扣费 |

画布使用 `ProjectCanvas` 保存布局和版本号，以项目权限、生命周期锁、预期版本及预期引用列表防止越权与覆盖。生成期间可保存布局，禁止改动生成输入。修改引用前归档受影响结果及衔接镜头结果，保留历史文件；不删除旧输出。

画布与供应商使用同一个有效引用解析函数。既有镜头维持自动角色/场景补充；作者编辑后保存为明确的手动选择。手动删除的引用不再被自动补回，新角色参考图或身份板也不自动改变该选择。默认模式不进入旧任务的映射快照，避免仅新增数据库默认字段就使既有输入指纹变化。

保存冲突或写入结果未知时保留草稿、提供下载和重新读取入口，阻止重复提交。加载失败保持只读。新连接仅允许本项目可用的当前角色、场景、道具图片；图生视频的首尾帧与历史输入按既有流程管理，不新增任意输出图片之间的依赖环。

媒体任务以数据库记录作为分发依据，只在首次创建时冻结积分。Worker 使用原任务执行，并在首次供应商提交前核对精确生成范围、素材指纹、渠道配置摘要、模型及价格。摘要不保存明文密钥。既有远端视频可接入队列继续查询，保留原始价格和来源快照。

每次图片付费 POST 先持久化提交标记。网络中断、成功响应不可解析和 HTTP 5xx 均保留冻结积分并停止自动重发；明确拒绝才允许释放。批次逐张提交，部分结果已生成但后续状态未知时，保存已知输出检查点并转为人工核对。视频保存远端任务号后延迟查询同一任务，查询失败不再次提交、不退款。尚未开始的排队任务可以取消；已执行或待核对任务不能通过取消绕过结算保护。

## 分阶段验证

- 冻结依赖安装、Prisma 生成和项目类型检查已通过。
- Linux 部署故障回归 27 项、Caddy 路由隔离 2 项通过。覆盖备份失败、空间不足、Redis AOF、无损 schema 同步、部署锁、就绪版本检查和回滚。
- PostgreSQL 专项验证覆盖权限、乐观并发、非法引用回滚、活跃任务排他、无变化保存、结果归档、衔接镜头失效、过期引用冲突、缺失引用清理。测试库与生产隔离。
- 浏览器专项回归 20 项通过，涵盖桌面/手机、浅色/深色、图片四模式、节点键盘移动、鼠标拖线、引用保存和恢复、草稿保护、冲突、未知写入与读取失败恢复。
- 图模型验证覆盖分页、搜索、历史/缺失素材、与供应商一致的自动引用和手动移除。
- 媒体专项真实 PostgreSQL/Redis 测试已验证任务身份、一次冻结、崩溃恢复、未知提交、部分图片结果保留、取消竞争、跨副本原子请求限速及视频原任务查询。供应商响应由受控夹具提供。
- 生产提示词经排队处理器提交及快照回归通过；前端 275 项单元测试、7 项传输测试、桌面/手机画布 20 项专项回归通过。最终工作区类型检查与完整构建通过。真实 MP4 管线本机首次执行缺少 FFmpeg，已补齐工具，正在全量测试中复验；未配置测试库而跳过的单独执行不计为通过。
- 以上不构成生产发布、真实供应商成本/质量或现金收款验收。完整 API/数据库、浏览器、压测、审计、构建和部署仍须完成。

## 开源来源与许可

| 项目 | 固定来源 | 采用范围 |
| --- | --- | --- |
| [TapCanvas](https://github.com/anymouschina/TapCanvas) | MIT，Copyright 2025 Beq；revision `8ca4825e9d3b83e3e6c1037d692703ed4a9c5416` | 图片比较交互适配；[完整许可](../../apps/web/public/licenses/TapCanvas-MIT.txt)随前端分发 |
| [xyflow / React Flow](https://github.com/xyflow/xyflow) | 社区版 MIT；安装精确版本 `@xyflow/react@13.0.3`；源码复核 revision `9635a064f9d44cc10c460e3a0c9ca20ad0852450` | 可编辑画布，保留默认归属链接和[完整许可](../../apps/web/public/licenses/ReactFlow-MIT.txt)；不包含 Pro 内容 |
| [BullMQ](https://github.com/taskforcesh/bullmq) | 社区版 MIT；既有依赖 | 扩展独立 Worker、调度和恢复，不包含 Pro 代码 |

TapCanvas 参考：

- [ImageCompareNode.tsx](https://github.com/anymouschina/TapCanvas/blob/8ca4825e9d3b83e3e6c1037d692703ed4a9c5416/apps/web/src/canvas/imageCompare/ImageCompareNode.tsx)
- [imageCompareNodeData.ts](https://github.com/anymouschina/TapCanvas/blob/8ca4825e9d3b83e3e6c1037d692703ed4a9c5416/apps/web/src/canvas/imageCompare/imageCompareNodeData.ts)
- [LICENSE](https://github.com/anymouschina/TapCanvas/blob/8ca4825e9d3b83e3e6c1037d692703ed4a9c5416/LICENSE)

未整体复制上游应用、服务或独立许可模块。用户提供的 `https://video.lijiajiaai.it.com` 公开抓取只显示登录入口，未声称检查登录后功能。

## 安全依据

1. [Effect GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw)：高危 ReDoS，首个修复版本 3.22.1。保持同主版本，定向覆盖 Prisma 配置依赖。
2. [picomatch GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)：官方于 `2026-11-18T15:38:56Z` 撤回。撤回公告不能作为现时阻塞，也不能据此取消审计。
3. 早期针对旧锁文件 350 个包名/392 个版本的 npm 官方公告查询返回空对象。这是版本公告匹配，不能替代新增依赖后的完整审计和 CI 安全门禁。

## 运行参数

- `GENERATION_WORKER_MODE=embedded` 为默认值；独立模式 `external` 使用 `deploy/docker-compose.worker.yml`。
- `GENERATION_CONCURRENCY=1`、`GENERATION_GLOBAL_CONCURRENCY=1`，默认每 60 秒最多 60 个文本任务。副本必须使用相同全局策略；任务额度不等同供应商请求数或 token 预算。
- `MEDIA_CONCURRENCY=2`、`MEDIA_GLOBAL_CONCURRENCY=2`，媒体批次内部串行。`MEDIA_RATE_LIMIT_MAX=20`、`MEDIA_RATE_LIMIT_DURATION_MS=60000` 控制任务调度；`MEDIA_SUBMISSION_RATE_MAX=20`、`MEDIA_SUBMISSION_RATE_DURATION_MS=60000` 另行控制实际付费提交。查询已有视频不占付费提交额度，独立 Worker 就绪需文本与媒体两个消费者均正常。
- Redis Lua 原子核对 BullMQ 元数据 `concurrency`、`max`、`duration`。相同配置可加入，不同配置拒绝启动，不产生部分覆盖。
- 调整共享预算须暂停队列、等待活跃任务结束、停止旧 Worker，使用 BullMQ 管理接口更改预算并同步副本配置，再恢复。禁止删除队列元数据规避冲突。
- 恢复每页最多 100 条，默认最多 8 路分发，复用持久任务 ID。未知上游提交不能自动重发。
- `MEDIA_PROCESS_CONCURRENCY=1`、`MEDIA_PROCESS_MAX_QUEUED=16`、`MEDIA_PROCESS_WAIT_TIMEOUT_MS=120000`。实际子进程关闭后释放槽位，队满和等待超时不启动新进程。
- Worker 心跳按 revision 隔离并使用 Redis 时间。独立 Worker 上线须同时验证数据库、Redis、心跳失效、进程终止恢复和付费幂等。
- 新增生产镜像独立 Worker 检查：隔离 Redis、双进程共享并发预算、重复 HTTP 请求、强制终止后的真实 BullMQ 恢复、未知提交保留冻结积分、心跳过期和旧版本隔离。已加入 CI，尚待镜像实测。
- 完整恢复演练同时暂停文本和媒体队列，避免恢复出的任务在验收期间改变数据库或计费状态。

## 发布空间

历史完整备份中的 184 个文件已核对 SHA256，34 个重复大文件改为共享相同内容的硬链接，释放约 2914 MiB。每份备份的目录、路径、内容、校验清单和完成标记均保留；备份载荷应保持只读，恢复时复制或解包到新位置。服务器可用空间恢复至约 3.8 GiB。当前与上一版镜像保留，仍需按最终 CI 镜像实际大小核对下载、展开、备份和运行余量。

## 后续发布门禁

1. 补齐完整真实媒体管线的回归验证；旧视频接入新队列的原任务与原报价保护已验证。
2. 完整审计、类型/构建、单元及隔离 PostgreSQL/Redis 测试、桌面/手机回归、有界并发与故障恢复验证。
3. 同步 GitHub，更新 PR #33，完成 PR CI、合并与 main CI；不能以 PR 成功代替生产发布。
4. 解决服务器发布空间预算，保留生产数据及当前/上一版镜像，执行备份与可回滚部署。
5. 核对 GitHub main、服务器 main、部署 revision、公开 readiness 一致，公开页面浏览器验收与工作区干净后才报告发布完成。
6. 真实供应商样片、账单和现金支付分别验收，不用模拟测试替代。
